import unittest
import numpy as np
import pandas as pd
from backend.ml.forecast import (candidates_for_history, features_for,
                                 fit_candidate, recursive_predictions)
from testing_lab.engine import generate_rows


class Phase3Tests(unittest.TestCase):
    def test_fast_path_matches_dataframe_recursion(self):
        data = generate_rows('irregular', 120, 501)
        dates = pd.DatetimeIndex([x['date'] for x in data])
        y = np.array([x['quantity'] for x in data], dtype=float)
        frame = pd.DataFrame([features_for(dates[i], y[:i], demand=True)
                              for i in range(14, 90)])
        for candidate in candidates_for_history(90):
            with self.subTest(name=candidate[0]):
                model = fit_candidate(candidate, frame, y[14:90], 76)
                expected = []
                for day in dates[90:]:
                    row = features_for(day, list(y[:90]) + expected, demand=True)
                    raw = model.predict(pd.DataFrame([row], columns=candidate[1]))[0]
                    expected.append(float(np.clip(raw, 0, 500)))
                actual = recursive_predictions(model, dates[90:], y[:90], 500)
                np.testing.assert_allclose(actual, expected, atol=1e-6, rtol=1e-6)

    def test_production_profile_keeps_reference_unchanged(self):
        active = dict((name, params) for name, _, params in candidates_for_history(180))
        legacy = dict((name, params) for name, _, params in candidates_for_history(180, legacy=True))
        self.assertEqual(active['regularized']['n_estimators'], 100)
        self.assertEqual(active['regularized']['min_child_weight'], 3)
        self.assertEqual(legacy['regularized']['n_estimators'], 100)
        self.assertEqual(active['original'], legacy['original'])
