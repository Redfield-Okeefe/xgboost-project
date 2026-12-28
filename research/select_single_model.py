"""Development-only profile comparison. Run from the root: python -m research.select_single_model."""
import json, numpy as np, pandas as pd, statistics
from research.archive import forecast_f5 as f
from testing_lab.engine import generate_rows,PATTERNS
data=json.load(open('backend/src/services/research-simulation.json'))
features=list(dict.fromkeys(f.ALL_FEATURES+f.ROBUST_FEATURES))
profiles={
'balanced':(100,2,.06,3,4),
'compact':(70,2,.07,5,5),
'flexible':(160,3,.045,3,4),
'conservative':(100,1,.07,4,5)}
def candidate(name):
 n,d,lr,mc,reg=profiles[name]
 return name,[x for x in features if x not in ('month','dayofyear')],{**f.BASE_PARAMS,'n_estimators':n,'max_depth':d,'learning_rate':lr,'min_child_weight':mc,'reg_lambda':reg}
def cases():
 for p in data['products']:
  if int(p['sku'][-2:]) not in [1,2,7,8,13,14]:continue
  dates=pd.date_range(data['from'], periods=data['days']); values=np.array(p['quantity'],float)
  for n in [244,304]:
   yield p['sku'],dates,values,n
 for pattern in PATTERNS:
  for seed in [11,42]:
   rows=generate_rows(pattern,395,seed); dates=pd.DatetimeIndex([x['date'] for x in rows]); values=np.array([x['quantity'] for x in rows],float)
   for n in [90,180,365]:yield pattern,dates,values,n
records=[]
for label,dates,values,n in cases():
 X=pd.DataFrame([f.features_for(dates[i],values[:i],demand=True) for i in range(14,n)])
 for profile in profiles:
  m=f.fit_candidate(candidate(profile),X,values[14:n],n-14)
  p=f.recursive_predictions(m,dates[n:n+30],values[:n],max(500.,max(values[:n])*3))
  for h in [7,14,30]:
   a=values[n:n+h]; baseline=np.resize(values[n-7:n],h)
   scale=max(1.,float(np.mean(values[:n])))
   records.append({'group':'retail' if label.startswith('SIM') else 'generated','profile':profile,'case':label,'n':n,'h':h,'mae':float(np.mean(abs(p[:h]-a))), 'normalized_mae':float(np.mean(abs(p[:h]-a))/scale),'baseline_normalized_mae':float(np.mean(abs(baseline-a))/scale)})
summary={}
for profile in profiles:
 r=[x for x in records if x['profile']==profile]; groups={g:statistics.mean(x['normalized_mae'] for x in r if x['group']==g) for g in ['retail','generated']}
 summary[profile]={'group_mean_normalized_mae':groups,'score':statistics.mean(groups.values()),'cases':len(r)}
print(json.dumps({'protocol':'Development only, 6 tuning SKUs + patterns seeds 11/42; 7/14/30 day forward blocks; normalized by mean known demand floor 1; equal group weight','profiles':profiles,'summary':summary,'selected':min(summary,key=lambda p:summary[p]['score'])},indent=2))
