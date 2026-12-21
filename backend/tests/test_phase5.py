import json
import unittest
from pathlib import Path
import numpy as np
import pandas as pd
from backend.ml.forecast import (candidates_for_history, features_for, fit_candidate,
                                 recursive_predictions, train)

DATA = json.loads((Path(__file__).parents[1]/'src'/'services'/'research-simulation.json').read_text())
DATES = pd.date_range(DATA['from'], periods=DATA['days'])

class Phase5Tests(unittest.TestCase):
    def test_shap_all_candidates_and_clipping(self):
        values = np.asarray(DATA['products'][-1]['quantity'], dtype=float)
        frame = pd.DataFrame([features_for(DATES[i],values[:i],demand=True) for i in range(14,100)])
        for candidate in candidates_for_history(100):
            with self.subTest(candidate=candidate[0]):
                model = fit_candidate(candidate,frame,values[14:100],86)
                for cap in (500, .25):
                    explanation = {}
                    predicted = recursive_predictions(model, DATES[100:107], values[:100], cap, explanation=explanation)
                    old = recursive_predictions(model, DATES[100:107], values[:100], cap)
                    np.testing.assert_array_equal(predicted,old)
                    for value, row in zip(predicted, explanation['days']):
                        raw = row['bias']+row['trendBase']+sum(f['contribution'] for f in row['features'])
                        self.assertAlmostEqual(raw,row['raw'],delta=1e-4)
                        self.assertAlmostEqual(row['raw']+row['adjustment'],value,places=6)
                        self.assertEqual(row['prediction'], round(float(value),1))
                        self.assertEqual(len(row['features']),len(model.get_booster().feature_names))
    def test_dataset_complete(self):
        self.assertEqual(len(DATA['products']),18)
        self.assertEqual(len({p['sku'] for p in DATA['products']}),18)
        self.assertEqual(DATES[-1].strftime('%Y-%m-%d'),DATA['to'])
        self.assertEqual(sum(len(p['quantity']) for p in DATA['products']),6552)
        for p in DATA['products']:
            self.assertEqual(len(p['quantity']),364)
            self.assertTrue(all(isinstance(v,int) and v>=0 for v in p['quantity']))
    def test_train_output_is_strict_json(self):
        for p,horizon in zip((DATA['products'][0],DATA['products'][8],DATA['products'][-1]),(7,14,30)):
            result=train({'rows':[{'date':d.strftime('%Y-%m-%d'),'quantity':v}
                 for d,v in zip(DATES,p['quantity'])],'horizon':horizon})
            json.dumps(result,allow_nan=False)
            self.assertEqual(len(result['metrics']['explanation']['days']),horizon)
            self.assertEqual(result['metrics']['experiment']['modelVersion'],'salestra-f5')
            self.assertTrue(result['metrics']['horizonBacktest']['available'])

if __name__=='__main__': unittest.main()
