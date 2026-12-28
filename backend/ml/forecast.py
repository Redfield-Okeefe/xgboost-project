"""Train a *real* XGBRegressor, evaluate chronologically, and make recursive forecasts.

Protocol: one JSON object on stdin, one JSON object on stdout. Errors use stderr.
Output metrics.explanation.days carries exact TreeSHAP values for the final recursive forecast.
Uses one fixed XGBRegressor profile selected offline; apply clipping before rounding.
Input: {"rows":[{"date":"YYYY-MM-DD","quantity":12},...],"horizon":7}
No external network needed. The model is fitted on incoming user-scoped data.
"""
import json
import re
import sys
import time
from datetime import timedelta
import numpy as np
import pandas as pd
from xgboost import XGBRegressor, DMatrix
from sklearn.metrics import mean_absolute_error

FEATURES = ['dayofweek', 'month', 'dayofyear', 'is_weekend', 'lag1', 'lag7', 'lag14', 'rolling7', 'rolling14']


EXTRA_FEATURES = ['rolling7_std', 'lag_change', 'is_month_end']
ALL_FEATURES = FEATURES + EXTRA_FEATURES
ROBUST_FEATURES = ['dayofweek', 'is_weekend', 'lag7', 'lag14', 'lag21', 'lag28',
                   'median28', 'zero_share28', 'positive_mean28', 'days_since_sale']


def demand_features(previous):
    # Keep the 14-day warmup. XGBoost handles unavailable long lags as missing.
    recent = previous[-28:]
    positive = [v for v in recent if v > 0]
    return {
        'lag21': float(recent[-21]) if len(recent) >= 21 else np.nan,
        'lag28': float(recent[-28]) if len(recent) >= 28 else np.nan,
        'median28': float(np.median(recent)),
        'zero_share28': 1 - len(positive) / len(recent),
        'positive_mean28': float(sum(positive) / len(positive)) if positive else 0.,
        'days_since_sale': next((i for i, v in enumerate(reversed(recent), 1) if v > 0), len(recent)+1),
    }


def features_for(day, previous, *, demand=False):
    """Only use observations strictly before target day."""
    arr = previous if isinstance(previous, (list, np.ndarray)) else list(previous)
    if len(arr) < 14:
        raise ValueError('Minimal 14 hari sebelumnya diperlukan untuk membentuk fitur.')
    return {
        **(demand_features(arr) if demand else {}),
        'time_index': len(arr),
        'dayofweek': int(day.weekday()),
        'month': int(day.month),
        'dayofyear': int(day.dayofyear),
        'is_weekend': int(day.weekday() >= 5),
        'lag1': float(arr[-1]),
        'lag7': float(arr[-7]),
        'lag14': float(arr[-14]),
        'rolling7': float(np.mean(arr[-7:])),
        'rolling14': float(np.mean(arr[-14:])),
        'rolling7_std': float(np.std(arr[-7:])),
        'lag_change': float(arr[-1]-arr[-7]),
        'is_month_end': int(day.is_month_end),
    }


def series_from_rows(rows):
    df = pd.DataFrame(rows)
    if not {'date', 'quantity'}.issubset(df.columns):
        raise ValueError('Kolom date dan quantity harus tersedia.')
    if not df['date'].map(lambda v: isinstance(v, str) and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', v) is not None).all():
        raise ValueError('Tanggal harus menggunakan format YYYY-MM-DD.')
    df['date'] = pd.to_datetime(df['date'], format='%Y-%m-%d', errors='raise')
    if df['quantity'].map(lambda v: isinstance(v, (bool, np.bool_))).any():
        raise ValueError('Quantity harus berupa angka, bukan boolean.')
    df['quantity'] = pd.to_numeric(df['quantity'], errors='raise')
    if not np.isfinite(df['quantity'].to_numpy(dtype=float)).all() or (df['quantity'] < 0).any():
        raise ValueError('Quantity tidak boleh negatif atau kosong.')
    if df['date'].duplicated().any():
        raise ValueError('Tanggal duplikat dalam histori.')
    if (df['date'] != df['date'].dt.normalize()).any():
        raise ValueError('Tanggal harus berupa tanggal harian.')
    df = df.sort_values('date')
    dates = pd.date_range(df['date'].min(), df['date'].max(), freq='D')
    if len(dates) > 1800:
        raise ValueError('Data melebihi 1800 hari; batasi periode training.')
    if len(dates) != len(df):
        raise ValueError('Histori memiliki tanggal kosong; isi 0 hanya jika benar-benar tidak ada penjualan.')
    series = df.set_index('date')['quantity'].reindex(dates).astype(float)
    if len(series) < 90:
        raise ValueError('Diperlukan setidaknya 90 hari data penjualan.')
    return series


def recursive_predictions(model, target_dates, observed, cap, *, explanation=None):
    """Forecast an entire block without reading actuals inside that block."""
    history = list(observed)
    predictions = []
    columns = list(getattr(model, 'feature_names_in_', FEATURES))
    estimator = model
    # Preserve the learned column order. Avoid allocating a DataFrame per day.
    fast = isinstance(estimator, XGBRegressor)
    if fast:
        names = list(estimator.feature_names_in_)
        row = np.empty((1, len(names)), dtype=np.float32)
    explanation_rows, explanation_bases, explanation_raw = [], [], []
    for date in target_dates:
        features = features_for(date, history, demand='lag28' in columns)
        if fast:
            base = 0.
            row[0] = [features[name] for name in names]
            raw = base + float(estimator.predict(row, validate_features=False)[0])
        else:
            raw = float(model.predict(pd.DataFrame([features], columns=columns))[0])
        value = min(max(0.0, raw), cap)
        if explanation is not None and fast:
            explanation_rows.append(row[0].copy())
            explanation_bases.append(base)
            explanation_raw.append(raw)
        predictions.append(value)
        history.append(value)
    if explanation is not None and explanation_rows:
        # Batch exact TreeSHAP on the same recursive inputs used for inference.
        contrib = estimator.get_booster().predict(
            DMatrix(np.asarray(explanation_rows), feature_names=names),
            pred_contribs=True, approx_contribs=False)
        explanation.update({
            'method': 'TreeSHAP', 'scope': 'final_refit_recursive_forecast',
            'trendAdjusted': False,
            'days': [
                {'date': date.strftime('%Y-%m-%d'), 'bias': float(c[-1]),
                 'trendBase': float(base), 'raw': float(raw),
                 'adjustment': float(value-raw),
                 'prediction': round(float(value), 1),
                 'features': [{'feature': name, 'value': float(v) if np.isfinite(v) else None,
                               'contribution': float(shap)}
                              for name, v, shap in zip(names, row_values, c[:-1])]}
                for date, c, base, raw, value, row_values in zip(
                    target_dates, contrib, explanation_bases, explanation_raw,
                    predictions, explanation_rows)]})
    return np.asarray(predictions, dtype=float)


def error_metrics(actual, predicted):
    nonzero = actual > 0
    return {
        'mae': round(float(mean_absolute_error(actual, predicted)), 2),
        'rmse': round(float(np.sqrt(np.mean((actual-predicted)**2))), 2),
        'wape': round(float(np.sum(np.abs(actual-predicted))/np.sum(actual)*100), 2) if np.sum(actual)>0 else None,
        'mape': round(float(np.mean(np.abs((actual[nonzero]-predicted[nonzero])/actual[nonzero]))*100), 2) if np.any(nonzero) else None,
        'testCount': int(len(actual)), 'nonzeroCount': int(nonzero.sum()),
        'excludedZeros': int((~nonzero).sum())
    }


def horizon_backtest(model, values, dates, start, horizon):
    """Fixed train split; non-overlapping complete holdout blocks.

    At each origin, actual history before that origin is known; no future
    actuals are used within a forecast block. The model is not refitted.
    A weekly seasonal-naive baseline repeats the last observed week.
    """
    available = len(values) - start
    blocks = available // horizon
    metadata = {'horizon': horizon, 'blocks': blocks, 'holdoutDays': available,
                'unusedDays': available - blocks*horizon,
                'method': 'recursive_nonoverlapping_holdout',
                'baselineMethod': 'seasonal_naive_7'}
    if not blocks:
        return {**metadata, 'available': False,
                'reason': 'Data uji belum cukup untuk satu blok horizon lengkap.'}
    actual, predicted, baseline = [], [], []
    cap = max(500.0, float(max(values[:start]))*3.0)
    for origin in range(start, start+blocks*horizon, horizon):
        known = values[:origin]
        predicted.extend(recursive_predictions(model, dates[origin:origin+horizon], known, cap))
        baseline.extend(np.resize(known[-7:], horizon))
        actual.extend(values[origin:origin+horizon])
    actual = np.asarray(actual, dtype=float)
    return {**metadata, 'available': True,
            'xgboost': error_metrics(actual, np.asarray(predicted)),
            'baseline': error_metrics(actual, np.asarray(baseline))}


MODEL_VERSION = 'salestra-xgb-single-v1'
MODEL_ID = 'xgboost-single'
# Locked after development-only validation (research/select_single_model.py).
# Squared error models expected quantity, including intermittent zero-sale days.
MODEL_PARAMS = dict(n_estimators=100, max_depth=1, learning_rate=0.07,
                    min_child_weight=4, reg_lambda=5, subsample=0.85,
                    colsample_bytree=0.9, objective='reg:squarederror',
                    random_state=42, n_jobs=2, tree_method='hist')
MODEL_FEATURES = list(dict.fromkeys(ALL_FEATURES + ROBUST_FEATURES))


def model_features(training_days):
    # Same calendar policy for holdout and refit; don't leak holdout length/content.
    return [name for name in MODEL_FEATURES
            if training_days >= 730 or name not in ('month', 'dayofyear')]


def fit_model(X, y, end, columns):
    model = XGBRegressor(**MODEL_PARAMS)
    model.fit(X.iloc[:end][columns], y[:end])
    return model


def train(payload):
    started = time.perf_counter()
    horizon = payload.get('horizon', 7)
    if isinstance(horizon, str) and horizon in ('7', '14', '30'):
        horizon = int(horizon)
    if isinstance(horizon, bool) or not isinstance(horizon, (int, float)) or horizon not in (7, 14, 30):
        raise ValueError('Horizon hanya boleh 7, 14 atau 30 hari.')
    horizon = int(horizon)
    series = series_from_rows(payload['rows'])
    values = series.to_numpy(dtype=float)
    dates = series.index
    X = pd.DataFrame([features_for(dates[i], values[:i], demand=True)
                      for i in range(14, len(series))])
    y = values[14:]
    cutoff = int(len(X)*0.8)
    if cutoff < 44 or len(X)-cutoff < 10:
        raise ValueError('Data training atau testing belum mencukupi.')
    columns = model_features(14 + cutoff)
    sparse = np.count_nonzero(values[:14+cutoff]) * 2 <= 14 + cutoff
    experiment = {'selected': MODEL_ID, 'modelVersion': MODEL_VERSION,
                  'selectionMethod': 'fixed_offline_development',
                  'parameters': dict(MODEL_PARAMS), 'features': columns,
                  'trainingEnd': dates[13+cutoff].strftime('%Y-%m-%d'),
                  'holdoutStart': dates[14+cutoff].strftime('%Y-%m-%d'),
                  'sparseHistory': bool(sparse)}
    model = fit_model(X, y, cutoff, columns)
    test_pred = np.maximum(0, model.predict(X.iloc[cutoff:][columns]))
    y_test = y[cutoff:]
    horizon_eval = horizon_backtest(model, values, dates, 14+cutoff, horizon)
    final = fit_model(X, y, len(X), columns)
    gains = final.get_booster().get_score(importance_type='gain')
    total_gain = sum(gains.values())
    importance = [{'feature': f, 'gainPercent': round(100*gains.get(f,0)/total_gain,2) if total_gain else 0}
                  for f in sorted(columns, key=lambda f: -gains.get(f,0))]
    future_dates = [dates[-1]+timedelta(days=i) for i in range(1,horizon+1)]
    explanation = {}
    future_values = recursive_predictions(final, future_dates, values, max(500.0,float(max(values))*3.0), explanation=explanation)
    future = [{'date': d.strftime('%Y-%m-%d'), 'quantity': round(float(v),1)}
              for d,v in zip(future_dates,future_values)]
    test_idx = dates[14+cutoff:]
    stride=max(1,len(test_idx)//24)
    test_preview=[{'date':d.strftime('%Y-%m-%d'),'actual':round(float(a),1),'predicted':round(float(p),1)} for d,a,p in zip(test_idx[::stride],y_test[::stride],test_pred[::stride])][-28:]
    recent=[{'date':d.strftime('%Y-%m-%d'),'quantity':round(float(v),1)} for d,v in zip(dates[-30:],values[-30:])]
    return {'metrics':{**error_metrics(y_test, test_pred),
                        'split':'Kronologis 80% train / 20% test setelah 14 hari warmup',
                        'note':'Evaluasi satu-langkah: fitur lag pada test menggunakan data aktual sebelumnya.',
                        'horizonBacktest':horizon_eval, 'experiment':experiment,
                        'featureImportance':importance, 'explanation':explanation, 'elapsedSeconds':round(time.perf_counter()-started,2),
                        'dataQuality':{'days':len(values), 'zeroDays':int((values==0).sum()),
                                       'from':dates[0].strftime('%Y-%m-%d'), 'to':dates[-1].strftime('%Y-%m-%d')}},
            'testPreview':test_preview,'history':recent,'predictions':future,
            'trainedRows':int(len(values)),'lastDataDate':dates[-1].strftime('%Y-%m-%d')}


def main():
    try:
        payload=json.load(sys.stdin)
        result=train(payload)
        sys.stdout.write(json.dumps(result,allow_nan=False)+'\n')
    except Exception as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)


if __name__=='__main__':
    main()
