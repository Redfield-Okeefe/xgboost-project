import json
import unittest
import numpy as np

from backend.ml.forecast import demand_features, train, MODEL_PARAMS, MODEL_ID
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

    def test_fixed_configuration_for_all_horizons_and_sparse_history(self):
        rows = generate_rows('spike', 180, 42)
        for horizon in (7, 14, 30):
            result = train({'rows': rows, 'horizon': horizon})
            json.dumps(result, allow_nan=False)
            exp = result['metrics']['experiment']
            self.assertEqual(exp['selected'], MODEL_ID)
            self.assertEqual(exp['parameters'], MODEL_PARAMS)
            self.assertNotIn('candidates', exp)
            self.assertIn('lag28', exp['features'])
            self.assertEqual(len(result['predictions']), horizon)
        sparse = [{**r,'quantity':r['quantity'] if i%4==0 else 0}
                  for i,r in enumerate(rows[:90])]
        exp = train({'rows':sparse,'horizon':7})['metrics']['experiment']
        self.assertTrue(exp['sparseHistory'])
        self.assertEqual(exp['parameters'], MODEL_PARAMS)
