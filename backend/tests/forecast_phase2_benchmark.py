"""Run from repo root via python -m backend.tests.forecast_phase2_benchmark > results.csv.

Requires the F1 revision in local Git history. Uses only synthetic data.
"""
import csv
from datetime import date, timedelta
from itertools import product
from pathlib import Path
import subprocess
import sys
import tempfile
from importlib.util import spec_from_file_location, module_from_spec

import numpy as np

from backend.ml import forecast
from testing_lab.engine import generate_rows, PATTERNS, DAYS, HORIZONS

BASE = '2e2e855d1f778c4a1888afe06bd0606bdc6c25e0'
STARTS = {109: '2024-12-29', 211: '2026-06-11', 307: '2026-09-18', 401: '2026-12-29'}


def scenarios():
    yield from product(PATTERNS, DAYS, HORIZONS, (11, 42, 73, 109, 211, 307, 401))
    yield from product(['sparse'], [180], HORIZONS, (503, 601, 701, 809))


def evaluate(old, pattern, n, h, seed):
    rows = generate_rows('stable' if pattern == 'sparse' else pattern, n+h, seed)
    if pattern == 'sparse':
        rng = np.random.default_rng(seed)
        for row in rows:
            row['quantity'] = int(rng.integers(5, 16)) if rng.random() < .25 else 0
    elif seed in STARTS:
        start = date.fromisoformat(STARTS[seed])
        for i, row in enumerate(rows):
            row['date'] = str(start + timedelta(days=i-n))
    actual = np.array([r['quantity'] for r in rows[n:]])

    def score(module):
        result = module.train({'rows': rows[:n], 'horizon': h})
        pred = result['predictions']
        assert [r['date'] for r in pred] == [r['date'] for r in rows[n:]]
        q = np.array([r['quantity'] for r in pred])
        assert np.isfinite(q).all() and min(q) >= 0
        return result['metrics']['experiment']['selected'], round(abs(q-actual).mean(), 5), round((q-actual).mean(), 5)

    weekly = np.resize([r['quantity'] for r in rows[n-7:n]], h)
    return [pattern, n, h, seed, rows[n]['date'], *score(old)[:2], *score(forecast),
            round(abs(weekly-actual).mean(), 5)]


def main():
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'phase1.py'
        path.write_bytes(subprocess.check_output(['git', 'show', BASE + ':backend/ml/forecast.py']))
        spec = spec_from_file_location('phase1', path)
        old = module_from_spec(spec)
        spec.loader.exec_module(old)
        writer = csv.writer(sys.stdout)
        writer.writerow(['Pola', 'Histori', 'Horizon', 'Seed', 'Awal prediksi', 'Model F1',
                         'MAE F1', 'Model F2', 'MAE F2', 'Bias F2', 'MAE mingguan'])
        for case in scenarios():
            writer.writerow(evaluate(old, *case))


if __name__ == '__main__':
    main()
