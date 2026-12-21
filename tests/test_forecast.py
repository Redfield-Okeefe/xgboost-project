"""Run from project root: python -m pytest tests/test_forecast.py -v"""
import json
import subprocess
import sys
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'backend' / 'ml' / 'forecast.py'


def make_rows(n=250):
    dates = pd.date_range('2025-01-01', periods=n)
    return [{'date': d.strftime('%Y-%m-%d'), 'quantity': int(max(0, round(12 + 4 * (d.dayofweek >= 5) + 2*np.sin(i/6) + (i % 13)/2)))} for i, d in enumerate(dates)]


def call(rows, horizon=7):
    p = subprocess.run([sys.executable, str(SCRIPT)], input=json.dumps({'rows': rows, 'horizon': horizon}), capture_output=True, text=True, timeout=50)
    return p


def test_real_xgboost_train_and_forecast():
    p = call(make_rows())
    assert p.returncode == 0, p.stderr
    r = json.loads(p.stdout)
    assert r['trainedRows'] == 250
    assert len(r['predictions']) == 7
    assert r['metrics']['testCount'] > 0
    assert r['metrics']['mae'] >= 0
    assert r['metrics']['mape'] is None or r['metrics']['mape'] >= 0
    assert all(x['quantity'] >= 0 for x in r['predictions'])
    assert r['predictions'][0]['date'] == '2025-09-08'


def test_missing_dates_rejected_and_explicit_zero_supported():
    rows = make_rows(200)
    rows[185]['quantity'] = 0
    p = call(rows[:45] + rows[46:], 14)
    assert p.returncode != 0
    assert 'tanggal' in p.stderr
    p = call(rows, 14)
    assert p.returncode == 0, p.stderr
    r = json.loads(p.stdout)
    assert r['metrics']['excludedZeros'] >= 1

def test_short_training_data_is_rejected():
    p = call(make_rows(40))
    assert p.returncode != 0
    assert '90 hari' in p.stderr


def test_invalid_horizon_is_rejected():
    p = call(make_rows(120), 3)
    assert p.returncode != 0
    assert 'Horizon' in p.stderr


def test_horizon_backtest_matches_holdout_and_baseline():
    r = json.loads(call(make_rows(250), 14).stdout)
    b = r['metrics']['horizonBacktest']
    assert b['available'] is True
    assert b['horizon'] == 14
    assert b['blocks'] == 3
    assert b['xgboost']['testCount'] == b['baseline']['testCount'] == 42
    assert b['unusedDays'] == 6
    assert b['xgboost']['mae'] >= 0
    rows = make_rows(250)
    actual = np.array([x['quantity'] for x in rows], dtype=float)
    start = 14 + int((len(rows)-14)*.8)
    errors = []
    for origin in range(start, start+42, 14):
        errors.extend(abs(actual[origin:origin+14]-np.resize(actual[origin-7:origin],14)))
    assert b['baseline']['mae'] == round(float(np.mean(errors)),2)


def test_short_holdout_reports_unavailable_without_blocking_forecast():
    p = call(make_rows(90), 30)
    assert p.returncode == 0, p.stderr
    r = json.loads(p.stdout)
    assert len(r['predictions']) == 30
    b = r['metrics']['horizonBacktest']
    assert b['available'] is False
    assert b['blocks'] == 0
    assert 'xgboost' not in b


def test_recursive_block_does_not_use_future_actuals():
    import importlib.util
    spec = importlib.util.spec_from_file_location('salestra_forecast', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    class LagModel:
        def predict(self, frame):
            return frame['lag1'].to_numpy()+1
    dates = pd.date_range('2025-01-01', periods=21)
    values = np.arange(21,dtype=float)
    result = module.recursive_predictions(LagModel(),dates[14:],values[:14],500)
    np.testing.assert_array_equal(result,np.arange(14,21))
    # Change unseen actuals: predictions from the same origin stay identical.
    values[14:] = 999
    np.testing.assert_array_equal(module.recursive_predictions(LagModel(),dates[14:],values[:14],500),result)

def test_tuning_is_train_only_and_comparison_is_fair():
    rows = make_rows(250)
    a = json.loads(call(rows, 14).stdout)
    cutoff = 14 + int((len(rows)-14)*.8)
    for row in rows[cutoff:]:
        row['quantity'] += 100
    b = json.loads(call(rows, 14).stdout)
    m = a['metrics']
    assert m['experiment'] == b['metrics']['experiment']
    assert m['experiment']['folds'] == 3
    assert {c['id'] for c in m['experiment']['candidates']} == {'original','regularized','extended','trend','robust'}
    assert m['horizonBacktest']['original']['testCount'] == m['horizonBacktest']['xgboost']['testCount']
    assert m['horizonBacktest']['alternative']['testCount'] == m['horizonBacktest']['baseline']['testCount']
    assert m['rmse'] >= m['mae']
    assert m['wape'] >= 0
    assert m['dataQuality']['days'] == 250
    assert m['featureImportance']

def test_duplicate_date_is_rejected():
    rows = make_rows()
    p = call(rows + [rows[0]])
    assert p.returncode != 0
    assert 'duplikat' in p.stderr.lower()


