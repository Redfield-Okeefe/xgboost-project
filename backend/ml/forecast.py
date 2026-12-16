"""Train a *real* XGBRegressor, evaluate chronologically, and make recursive forecasts.

Protocol: one JSON object on stdin, one JSON object on stdout. Errors use stderr.
Input: {"rows":[{"date":"YYYY-MM-DD","quantity":12},...],"horizon":7}
No external network needed. The model is fitted on incoming user-scoped data.
"""
import json
import sys
from datetime import timedelta
import numpy as np
import pandas as pd
from xgboost import XGBRegressor
from sklearn.metrics import mean_absolute_error

FEATURES = ['dayofweek', 'month', 'dayofyear', 'is_weekend', 'lag1', 'lag7', 'lag14', 'rolling7', 'rolling14']


def features_for(day, previous):
    """Only use observations strictly before target day."""
    arr = list(previous)
    if len(arr) < 14:
        raise ValueError('Minimal 14 hari sebelumnya diperlukan untuk membentuk fitur.')
    return {
        'dayofweek': int(day.weekday()),
        'month': int(day.month),
        'dayofyear': int(day.dayofyear),
        'is_weekend': int(day.weekday() >= 5),
        'lag1': float(arr[-1]),
        'lag7': float(arr[-7]),
        'lag14': float(arr[-14]),
        'rolling7': float(np.mean(arr[-7:])),
        'rolling14': float(np.mean(arr[-14:])),
    }


def series_from_rows(rows):
    df = pd.DataFrame(rows)
    if not {'date', 'quantity'}.issubset(df.columns):
        raise ValueError('Kolom date dan quantity harus tersedia.')
    df['date'] = pd.to_datetime(df['date'], errors='raise', utc=True).dt.tz_localize(None)
    df['quantity'] = pd.to_numeric(df['quantity'], errors='raise')
    if not np.isfinite(df['quantity'].to_numpy(dtype=float)).all() or (df['quantity'] < 0).any():
        raise ValueError('Quantity tidak boleh negatif atau kosong.')
    df = df.groupby('date', as_index=False)['quantity'].sum().sort_values('date')
    dates = pd.date_range(df['date'].min(), df['date'].max(), freq='D')
    if len(dates) > 1800:
        raise ValueError('Data melebihi 1800 hari; batasi periode training.')
    # Missing date treated as no sales for this prototype. In real deployment, missingness may mean unavailable data.
    series = df.set_index('date')['quantity'].reindex(dates, fill_value=0).astype(float)
    if len(series) < 90:
        raise ValueError('Diperlukan setidaknya 90 hari data penjualan.')
    return series


def recursive_predictions(model, target_dates, observed, cap):
    """Forecast an entire block without reading actuals inside that block."""
    history = list(observed)
    predictions = []
    for date in target_dates:
        row = pd.DataFrame([features_for(date, history)], columns=FEATURES)
        value = min(max(0.0, float(model.predict(row)[0])), cap)
        predictions.append(value)
        history.append(value)
    return np.asarray(predictions, dtype=float)


def error_metrics(actual, predicted):
    nonzero = actual > 0
    return {
        'mae': round(float(mean_absolute_error(actual, predicted)), 2),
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


def train(payload):
    horizon = int(payload.get('horizon', 7))
    if horizon not in (7, 14, 30):
        raise ValueError('Horizon hanya boleh 7, 14 atau 30 hari.')
    series = series_from_rows(payload['rows'])
    values = series.to_numpy(dtype=float)
    dates = series.index
    feature_rows = [features_for(dates[i], values[:i]) for i in range(14, len(series))]
    X = pd.DataFrame(feature_rows, columns=FEATURES)
    y = values[14:]
    cutoff = int(len(X)*0.8)
    if cutoff < 30 or len(X)-cutoff < 10:
        raise ValueError('Data training atau testing belum mencukupi.')
    params = dict(n_estimators=140, max_depth=4, learning_rate=0.06, subsample=0.85,
                  colsample_bytree=0.9, objective='reg:squarederror', random_state=42,
                  n_jobs=2, tree_method='hist')
    model = XGBRegressor(**params)
    model.fit(X.iloc[:cutoff], y[:cutoff])
    test_pred = np.maximum(0, model.predict(X.iloc[cutoff:]))
    y_test = y[cutoff:]
    nz = y_test > 0
    mape = float(np.mean(np.abs((y_test[nz]-test_pred[nz])/y_test[nz]))*100) if np.any(nz) else None
    mae = float(mean_absolute_error(y_test, test_pred))
    horizon_eval = horizon_backtest(model, values, dates, 14+cutoff, horizon)
    # Refit on all observed data after time-ordered holdout evaluation.
    final = XGBRegressor(**params)
    final.fit(X, y)
    future_dates = [dates[-1]+timedelta(days=i) for i in range(1,horizon+1)]
    future_values = recursive_predictions(final, future_dates, values, max(500.0,float(max(values))*3.0))
    future = [{'date': d.strftime('%Y-%m-%d'), 'quantity': round(float(v),1)}
              for d,v in zip(future_dates,future_values)]
    test_idx = dates[14+cutoff:]
    stride=max(1,len(test_idx)//24)
    test_preview=[{'date':d.strftime('%Y-%m-%d'),'actual':round(float(a),1),'predicted':round(float(p),1)} for d,a,p in zip(test_idx[::stride],y_test[::stride],test_pred[::stride])][-28:]
    recent=[{'date':d.strftime('%Y-%m-%d'),'quantity':round(float(v),1)} for d,v in zip(dates[-30:],values[-30:])]
    return {'metrics':{'mape':round(mape,2) if mape is not None else None,'mae':round(mae,2),
                        'excludedZeros':int((~nz).sum()),'testCount':int(len(y_test)),
                        'nonzeroCount':int(nz.sum()),'split':'Kronologis 80% train / 20% test',
                        'note':'Evaluasi satu-langkah: fitur lag pada test menggunakan data aktual sebelumnya.',
                        'horizonBacktest':horizon_eval},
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
