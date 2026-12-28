"""Evaluate locked production profile on unseen seeds and prior research SKUs.
The 12 research SKUs were used in earlier project audits; not external validation.
No retuning on these results. Run: python -m research.evaluate_single_model.
"""
import json
from statistics import mean
from pathlib import Path
import numpy as np
import pandas as pd
import xgboost
from backend.ml.forecast import train, MODEL_VERSION, MODEL_PARAMS, recursive_predictions, features_for
from research.archive.forecast_f5 import train as train_f5
from testing_lab.engine import generate_rows, PATTERNS

def cases():
    data=json.loads(Path('backend/src/services/research-simulation.json').read_text())
    dates=pd.date_range(data['from'], periods=data['days'])
    for p in data['products']:
        if int(p['sku'][-2:]) in (1,2,7,8,13,14): continue
        rows=[{'date':d.strftime('%Y-%m-%d'),'quantity':v} for d,v in zip(dates,p['quantity'])]
        for h in (7,14,30): yield 'research',p['sku'],rows,334,h
    for pattern in PATTERNS:
        for seed in (73,109):
            rows=generate_rows(pattern,395,seed)
            for n in (90,180,365):
                for h in (7,14,30): yield 'new_seeds',f'{pattern}-{seed}',rows,n,h

def evaluate():
    records=[]
    for group,label,rows,n,h in cases():
        payload={'rows':rows[:n],'horizon':h}
        new=train(payload)
        old=train_f5(payload)
        assert new['metrics']['experiment']['parameters']==MODEL_PARAMS
        assert new['metrics']['experiment']['modelVersion']==MODEL_VERSION
        assert len(new['predictions'])==h
        assert [p['date'] for p in new['predictions']]==[p['date'] for p in rows[n:n+h]]
        assert all(np.isfinite(p['quantity']) and p['quantity']>=0 for p in new['predictions'])
        for p,e in zip(new['predictions'],new['metrics']['explanation']['days']):
            assert abs(e['bias']+sum(f['contribution'] for f in e['features'])-e['raw'])<1e-4
            assert round(e['raw']+e['adjustment'],1)==p['quantity']
        actual=np.asarray([r['quantity'] for r in rows[n:n+h]])
        baseline=np.resize([r['quantity'] for r in rows[n-7:n]],h)
        def mae(pred): return float(np.mean(abs(np.asarray(pred)-actual)))
        records.append({'group':group,'case':label,'history':n,'horizon':h,
                        'single_mae':mae([p['quantity'] for p in new['predictions']]),
                        'f5_mae':mae([p['quantity'] for p in old['predictions']]),
                        'weekly_mae':mae(baseline)})
    summary=[]
    for group in ('research','new_seeds'):
        for h in (7,14,30):
            subset=[r for r in records if r['group']==group and r['horizon']==h]
            summary.append({'group':group,'horizon':h,'cases':len(subset),
                            **{key:round(mean(r[key] for r in subset),4) for key in ('single_mae','f5_mae','weekly_mae')},
                            'wins_vs_weekly':sum(r['single_mae']<r['weekly_mae'] for r in subset)})
    return {'modelVersion':MODEL_VERSION,'parameters':MODEL_PARAMS,'xgboost':xgboost.__version__,'numpy':np.__version__,'pandas':pd.__version__,'summary':summary,'cases':records}

if __name__=='__main__': print(json.dumps(evaluate(),ensure_ascii=False,indent=2,allow_nan=False))
