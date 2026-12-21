"""Run from the repo root: python -m unittest discover -s backend/tests -p 'test_forecast_calendar.py'."""
import unittest

from backend.ml.forecast import candidates_for_history, train
from testing_lab.engine import generate_rows


class ForecastCalendarTests(unittest.TestCase):
    def test_calendar_policy_and_legacy(self):
        for days in [74, 294, 729]:
            for _, columns, _ in candidates_for_history(days):
                self.assertFalse({'month', 'dayofyear'}.intersection(columns))
                self.assertIn('dayofweek', columns)
        self.assertIn('month', candidates_for_history(730)[0][1])
        self.assertIn('dayofyear', candidates_for_history(294, legacy=True)[0][1])

    def test_decline_does_not_jump_back_to_january_sales(self):
        rows = generate_rows('decline', 372, 73)
        result = train({'rows': rows[:365], 'horizon': 7})
        future = result['predictions']
        self.assertEqual([r['date'] for r in future], [r['date'] for r in rows[365:]])
        self.assertLess(max(r['quantity'] for r in future), 25)
        for c in result['metrics']['experiment']['candidates']:
            self.assertFalse({'month', 'dayofyear'}.intersection(c['features']))

    def test_holdout_cannot_change_validation(self):
        rows = generate_rows('stable', 90, 42)
        def evaluate():
            return train({'rows': rows, 'horizon': 30})['metrics']
        before = evaluate()
        self.assertFalse(before['horizonBacktest']['available'])
        for r in rows[74:]:
            r['quantity'] += 1000
        after = evaluate()
        self.assertEqual(before['experiment'], after['experiment'])
        self.assertNotEqual(before['mae'], after['mae'])


if __name__ == '__main__':
    unittest.main()
