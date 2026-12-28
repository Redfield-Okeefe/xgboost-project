import unittest
import numpy as np
import pandas as pd
from backend.ml.forecast import (model_features, features_for,
                                 fit_model, recursive_predictions, MODEL_PARAMS)
from testing_lab.engine import generate_rows


class Phase3Tests(unittest.TestCase):
    def test_fast_path_matches_dataframe_recursion(self):
        data = generate_rows('irregular', 120, 501)
        dates = pd.DatetimeIndex([x['date'] for x in data])
        y = np.array([x['quantity'] for x in data], dtype=float)
        frame = pd.DataFrame([features_for(dates[i], y[:i], demand=True)
                              for i in range(14, 90)])
        columns = model_features(90)
        model = fit_model(frame, y[14:90], 76, columns)
        expected = []
        for day in dates[90:]:
            row = features_for(day, list(y[:90]) + expected, demand=True)
            raw = model.predict(pd.DataFrame([row], columns=columns))[0]
            expected.append(float(np.clip(raw, 0, 500)))
        actual = recursive_predictions(model, dates[90:], y[:90], 500)
        np.testing.assert_allclose(actual, expected, atol=1e-6, rtol=1e-6)

    def test_fixed_profile(self):
        self.assertEqual(MODEL_PARAMS['objective'], 'reg:squarederror')
        self.assertEqual(MODEL_PARAMS['max_depth'], 1)
        self.assertEqual(MODEL_PARAMS['n_estimators'], 100)
