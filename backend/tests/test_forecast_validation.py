"""Strict input and all-zero demand regressions."""
import unittest
import numpy as np
import pandas as pd
from backend.ml.forecast import series_from_rows, train
from testing_lab.engine import generate_rows


class ForecastValidationTests(unittest.TestCase):
    def test_horizon_cannot_be_silently_rounded_or_coerced(self):
        rows = generate_rows('stable', 90, 42)
        for horizon in (7.1, 14.9, 30.5, [7], {}, True, None, '7.5', '0x7'):
            with self.subTest(horizon=horizon), self.assertRaisesRegex(ValueError, 'Horizon'):
                train({'rows': rows, 'horizon': horizon})

    def test_invalid_daily_date_and_quantity_types(self):
        rows = generate_rows('stable', 90, 42)
        for key, value in [('date', 0), ('date', None), ('date', '2025-01-01T00:00:00Z'),
                           ('date', '2025-02-30'), ('quantity', True), ('quantity', False),
                           ('quantity', -1), ('quantity', None), ('quantity', np.inf),
                           ('quantity', np.nan)]:
            with self.subTest(key=key, value=value), self.assertRaises((ValueError, TypeError)):
                series_from_rows([{**rows[0], key: value}, *rows[1:]])

    def test_data_length_bounds_and_csv_compatibility(self):
        rows = [{'date': d.strftime('%Y-%m-%d'), 'quantity': i % 12}
                for i, d in enumerate(pd.date_range('2020-01-01', periods=1801))]
        for n in (89, 1801):
            with self.subTest(n=n), self.assertRaises(ValueError):
                series_from_rows(rows[:n])
        self.assertEqual(len(series_from_rows(rows[:1800])), 1800)
        strings = [{**r, 'quantity': str(r['quantity'])} for r in rows[:90]]
        np.testing.assert_array_equal(series_from_rows(strings), series_from_rows(rows[:90]))

    def test_zero_history_reports_undefined_percent_metrics(self):
        rows = [{**r, 'quantity': 0} for r in generate_rows('stable', 180, 42)]
        r = train({'rows': rows, 'horizon': 14})
        self.assertTrue(all(p['quantity'] == 0 for p in r['predictions']))
        for metrics in (r['metrics'], r['metrics']['horizonBacktest']['xgboost']):
            self.assertEqual(metrics['mae'], 0)
            self.assertEqual(metrics['rmse'], 0)
            self.assertIsNone(metrics['mape'])
            self.assertIsNone(metrics['wape'])
