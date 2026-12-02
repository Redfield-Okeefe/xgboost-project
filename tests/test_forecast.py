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


def test_missing_dates_and_zero_actual_are_handled():
    rows = make_rows(200)
    rows = [r for i,r in enumerate(rows) if i % 19 != 0 or i == 0]
    rows[45]['quantity'] = 0
    p = call(rows, 14)
    assert p.returncode == 0, p.stderr
    r = json.loads(p.stdout)
    assert r['trainedRows'] == 200
    assert len(r['predictions']) == 14
    assert r['metrics']['excludedZeros'] >= 1


def test_short_training_data_is_rejected():
    p = call(make_rows(40))
    assert p.returncode != 0
    assert '90 hari' in p.stderr


def test_invalid_horizon_is_rejected():
    p = call(make_rows(120), 3)
    assert p.returncode != 0
    assert 'Horizon' in p.stderr
