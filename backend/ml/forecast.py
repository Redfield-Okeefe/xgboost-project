"""Train a *real* XGBRegressor, evaluate chronologically, and make recursive forecasts.

Protocol: one JSON object on stdin, one JSON object on stdout. Errors use stderr.
Output metrics.explanation.days carries exact TreeSHAP values for the final recursive forecast.
For trend models, add trendBase separately. Apply adjustment before rounding to one decimal.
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
    trend = isinstance(model, TrendRegressor)
    estimator = model.residual if trend else model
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
            if trend:
                base = model.intercept + model.slope * features['time_index']
                for name, offset in TREND_OFFSETS:
                    features[name] -= base - offset * model.slope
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
            'trendAdjusted': trend,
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


BASE_PARAMS = dict(n_estimators=140, max_depth=4, learning_rate=0.06, subsample=0.85,
                   colsample_bytree=0.9, objective='reg:squarederror', random_state=42,
                   n_jobs=2, tree_method='hist')
CANDIDATES = [
    ('original', FEATURES, BASE_PARAMS),
    ('regularized', ALL_FEATURES, {**BASE_PARAMS, 'max_depth': 2, 'n_estimators': 100,
                                  'learning_rate': 0.08, 'min_child_weight': 3, 'reg_lambda': 3}),
    ('extended', ALL_FEATURES, {**BASE_PARAMS, 'max_depth': 3, 'n_estimators': 180,
                               'learning_rate': 0.04, 'reg_lambda': 2}),
    ('trend', ['time_index','dayofweek','is_weekend','lag1','lag7','lag14','rolling7','rolling14'],
     {**BASE_PARAMS, 'max_depth': 2, 'n_estimators': 60, 'learning_rate': 0.05,
      'min_child_weight': 4, 'reg_lambda': 5}),
    ('robust', ROBUST_FEATURES,
     {**BASE_PARAMS, 'objective': 'reg:absoluteerror', 'max_depth': 2, 'n_estimators': 60,
      'learning_rate': 0.045, 'min_child_weight': 5, 'reg_lambda': 4}),
]


TREND_OFFSETS = [('lag1',1), ('lag7',7), ('lag14',14), ('rolling7',4), ('rolling14',7.5)]


class TrendRegressor:
    """Extrapolate a linear trend and use shallow trees to estimate daily deviations."""
    def __init__(self, params):
        self.residual = XGBRegressor(**params)

    def detrend(self, frame):
        t = frame['time_index'].to_numpy(dtype=float)
        base = self.intercept + self.slope*t
        features = frame.drop(columns=['time_index']).copy()
        for name, offset in TREND_OFFSETS:
            features[name] -= base - offset*self.slope
        return features, base

    def fit(self, frame, y):
        self.feature_names_in_ = frame.columns.to_list()
        self.slope, self.intercept = np.polyfit(frame['time_index'], y, 1)
        features, base = self.detrend(frame)
        self.residual.fit(features, y-base)

    def predict(self, frame):
        features, base = self.detrend(frame)
        return base + self.residual.predict(features)

    def get_booster(self):
        return self.residual.get_booster()


def fit_candidate(candidate, X, y, end):
    _, columns, params = candidate
    model = TrendRegressor(params) if candidate[0] == 'trend' else XGBRegressor(**params)
    model.fit(X.iloc[:end][columns], y[:end])
    return model


def tune(X, y, values, dates, cutoff, horizon, candidates, *, max_folds=3):
    # Add a third origin when possible without shortening the validation horizon.
    validation_horizon = max(h for h in (7, 14, 30)
                             if h <= horizon and cutoff - 2*h >= 30)
    folds = 3 if max_folds >= 3 and cutoff - 3*validation_horizon >= 30 else 2
    scores = []
    for c in candidates:
        errors = []
        for origin in range(cutoff-folds*validation_horizon, cutoff, validation_horizon):
            model = fit_candidate(c, X, y, origin)
            start = 14+origin
            known = values[:start]
            pred = recursive_predictions(model, dates[start:start+validation_horizon], known,
                                         max(500., float(max(known))*3))
            errors.extend(abs(values[start:start+validation_horizon]-pred))
        scores.append(float(np.mean(errors)))
    alternate = min(range(1, len(scores)), key=lambda i: scores[i])
    winner = min(range(len(scores)), key=lambda i: scores[i])
    experiment = {'selected': candidates[winner][0], 'alternative': candidates[alternate][0],
                  'folds': folds, 'validationHorizon': validation_horizon, 'trainingEnd': dates[13+cutoff].strftime('%Y-%m-%d'),
                  'holdoutStart': dates[14+cutoff].strftime('%Y-%m-%d'),
                  'candidates': [{'id': c[0], 'mae': round(score, 4), 'parameters': c[2],
                                  'features': list(c[1])} for c, score in zip(candidates, scores)]}
    return winner, alternate, experiment


def candidates_for_history(training_days, legacy=False):
    if legacy:
        return CANDIDATES[:3]
    # A single year can make annual calendar fields proxies for a trend.
    # Use the same columns for validation, evaluation and final refit.
    if training_days < 730:
        return [(name, [f for f in cols if f not in ('month', 'dayofyear')], params)
                for name, cols, params in CANDIDATES]
    return CANDIDATES


def train(payload, *, legacy=False):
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
    X = pd.DataFrame([features_for(dates[i], values[:i], demand=not legacy)
                      for i in range(14, len(series))])
    y = values[14:]
    cutoff = int(len(X)*0.8)
    if cutoff < 44 or len(X)-cutoff < 10:
        raise ValueError('Data training atau testing belum mencukupi.')
    candidates = candidates_for_history(14 + cutoff, legacy)
    # With a zero median, absolute loss can favour near-zero daily forecasts
    # even when total demand is material. Keep the squared-loss candidates.
    sparse = np.count_nonzero(values[:14+cutoff]) * 2 <= 14 + cutoff
    if sparse and not legacy:
        candidates = [c for c in candidates if c[0] != 'robust']
    # Preserve the phase-one selection protocol for sparse products.
    winner, alternate, experiment = tune(
        X, y, values, dates, cutoff, horizon, candidates,
        max_folds=2 if legacy or sparse else 3)

    experiment['sparseHistory'] = bool(sparse)
    if not legacy:
        experiment['modelVersion'] = 'salestra-f5'
    fitted = {i: fit_candidate(candidates[i], X, y, cutoff) for i in {0, winner, alternate}}
    model = fitted[winner]
    test_pred = np.maximum(0, model.predict(X.iloc[cutoff:][candidates[winner][1]]))
    y_test = y[cutoff:]
    horizon_eval = horizon_backtest(model, values, dates, 14+cutoff, horizon)
    if horizon_eval['available']:
        for label, idx in [('original', 0), ('alternative', alternate)]:
            horizon_eval[label] = (horizon_eval['xgboost'] if idx == winner else
                horizon_backtest(fitted[idx], values, dates, 14+cutoff, horizon)['xgboost'])
    final = fit_candidate(candidates[winner], X, y, len(X))
    gains = final.get_booster().get_score(importance_type='gain')
    total_gain = sum(gains.values())
    importance = [{'feature': f, 'gainPercent': round(100*gains.get(f,0)/total_gain,2) if total_gain else 0}
                  for f in sorted(candidates[winner][1], key=lambda f: -gains.get(f,0)) if f != 'time_index']
    if candidates[winner][0] == 'trend':
        experiment['trendSlopePerDay'] = round(float(model.slope), 6)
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
