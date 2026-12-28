"""Reproduce the internal chronological audit for every research SKU and horizon.

Run from repository root: python -m backend.tests.audit_research
Neither this audit nor its input uses MongoDB. No accuracy claim about real stores.
"""
import json
from pathlib import Path
from statistics import mean
import math

import numpy as np
import pandas as pd
import xgboost
from backend.ml.forecast import train

DATA = Path(__file__).resolve().parents[1] / 'src/services/research-simulation.json'


def audit():
    dataset = json.loads(DATA.read_text(encoding='utf-8'))
    dates = pd.date_range(dataset['from'], periods=dataset['days'])
    results = []
    assert len(dataset['products']) == 18 and len(dates) == 364
    for product in dataset['products']:
        quantities = np.array(product['quantity'], dtype=float)
        assert len(quantities) == len(dates) and np.isfinite(quantities).all()
        assert (quantities >= 0).all()
        rows = [{'date': d.strftime('%Y-%m-%d'), 'quantity': float(v)}
                for d, v in zip(dates, quantities)]
        for horizon in (7, 14, 30):
            result = train({'rows': rows, 'horizon': horizon})
            json.dumps(result, allow_nan=False)
            metric = result['metrics']
            selected = metric['experiment']['selected']
            backtest = metric['horizonBacktest']
            prediction = result['predictions']
            future = pd.date_range(dates[-1] + pd.Timedelta(days=1), periods=horizon)
            assert len(prediction) == horizon
            assert [p['date'] for p in prediction] == future.strftime('%Y-%m-%d').tolist()
            assert all(math.isfinite(p['quantity']) and p['quantity'] >= 0 for p in prediction)
            assert backtest['available']
            start = 14 + int((len(dates) - 14) * .8)
            blocks = (len(dates) - start) // horizon
            actual = quantities[start:start + blocks*horizon]
            baseline = np.concatenate([np.resize(quantities[i-7:i], horizon)
                                       for i in range(start, start + blocks*horizon, horizon)])
            assert backtest['blocks'] == blocks
            assert backtest['xgboost']['testCount'] == backtest['baseline']['testCount'] == len(actual)
            assert math.isclose(backtest['baseline']['mae'], round(float(np.mean(abs(actual-baseline))),2), abs_tol=1e-8)
            assert metric['experiment']['holdoutStart'] == dates[start].strftime('%Y-%m-%d')
            assert len(metric['explanation']['days']) == horizon
            for p, explanation in zip(prediction, metric['explanation']['days']):
                raw = explanation['bias'] + explanation['trendBase'] + sum(f['contribution'] for f in explanation['features'])
                assert math.isclose(raw, explanation['raw'], abs_tol=1e-4)
                assert explanation['date'] == p['date']
                assert explanation['prediction'] == p['quantity']
                assert round(explanation['raw'] + explanation['adjustment'], 1) == p['quantity']
            results.append({'sku': product['sku'], 'horizon': horizon, 'selected': selected,
                            'observations': len(actual),
                            'mae': backtest['xgboost']['mae'], 'baseline_mae': backtest['baseline']['mae'],
                            'rmse': backtest['xgboost']['rmse']})
    summary = []
    for horizon in (7, 14, 30):
        cases = [r for r in results if r['horizon'] == horizon]
        summary.append({'horizon': horizon, 'cases': len(cases), 'observations_per_case': cases[0]['observations'],
                        'mean_mae': round(mean(r['mae'] for r in cases), 4),
                        'mean_baseline_mae': round(mean(r['baseline_mae'] for r in cases), 4),
                        'mean_rmse': round(mean(r['rmse'] for r in cases), 4),
                        'wins': sum(r['mae'] < r['baseline_mae'] for r in cases),
                        'ties': sum(r['mae'] == r['baseline_mae'] for r in cases),
                        'losses': sum(r['mae'] > r['baseline_mae'] for r in cases)})
    return {'modelVersion': metric['experiment']['modelVersion'], 'xgboost': xgboost.__version__, 'numpy': np.__version__, 'pandas': pd.__version__,
            'protocol': 'Internal recursive chronological holdout; same dates and weekly baseline; synthetic UCI-derived dataset.',
            'cases_passed': len(results), 'forecast_days_verified': sum(r['horizon'] for r in results),
            'summary': summary, 'cases': results}


if __name__ == '__main__':
    print(json.dumps(audit(), ensure_ascii=False, indent=2, allow_nan=False))
