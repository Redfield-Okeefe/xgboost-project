import json
import unittest
import numpy as np

from backend.ml.forecast import demand_features, train
from testing_lab.engine import generate_rows


class DemandFeaturesTests(unittest.TestCase):
    def test_uses_only_recent_history(self):
        recent = [3, 4] + [0] * 5 + [7] + [0] * 20
        features = demand_features([999] + recent)
        self.assertEqual(features['lag21'], 7)
        self.assertEqual(features['lag28'], 3)
        self.assertEqual(features['days_since_sale'], 21)
        self.assertAlmostEqual(features['zero_share28'], 25 / 28)
        self.assertAlmostEqual(features['positive_mean28'], 14 / 3)
        self.assertEqual(features['median28'], 0)

    def test_no_fabricated_history(self):
        short = demand_features([0] * 14)
        self.assertTrue(np.isnan(short['lag21']) and np.isnan(short['lag28']))
        self.assertEqual(short['zero_share28'], 1)
        self.assertEqual(short['positive_mean28'], 0)
        self.assertEqual(demand_features([0] * 40)['days_since_sale'], 29)
        self.assertEqual(demand_features([5] * 27 + [1000])['median28'], 5)

    def test_validation_and_legacy(self):
        rows = generate_rows('spike', 180, 42)
        payload = {'rows': rows, 'horizon': 30}
        result = train(payload)
        json.dumps(result, allow_nan=False)
        exp = result['metrics']['experiment']
        self.assertEqual(exp['folds'], 3)
        self.assertEqual(len(exp['candidates']), 5)
        self.assertEqual(exp['candidates'][-1]['id'], 'robust')
        self.assertIn('lag28', exp['candidates'][-1]['features'])
        self.assertEqual(len(result['predictions']), 30)
        legacy = train(payload, legacy=True)['metrics']['experiment']
        self.assertEqual((legacy['folds'], len(legacy['candidates'])), (2, 3))

    def test_sparse_history_avoids_median_collapse(self):
        rows = generate_rows('stable', 90, 42)
        for i, r in enumerate(rows):
            if i % 4:
                r['quantity'] = 0
        result = train({'rows': rows, 'horizon': 7})
        exp = result['metrics']['experiment']
        self.assertTrue(exp['sparseHistory'])
        self.assertEqual(exp['folds'], 2)
        self.assertNotIn('robust', [c['id'] for c in exp['candidates']])
