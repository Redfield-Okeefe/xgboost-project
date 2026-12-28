"""Offline benchmark, using the pinned phase 2 model. See research/README.md."""
import csv, sys, tempfile, subprocess, time, importlib.util
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
import pandas as pd
from research.archive import forecast_f5 as forecast

REF = "5b0028deb0eefdbc666c7a458ebe2659f6504e89"
GRID = {'F2': None, 'ringan': (45, 2, .06, 6, 6),
        'dangkal': (55, 1, .08, 8, 8), 'sedang': (90, 3, .045, 4, 5)}
NAMES = ['Tas katun', 'Buku catatan', 'Mug keramik', 'Tempat pensil', 'Kartu ucapan',
         'Pita kado', 'Bingkai foto', 'Kotak hadiah', 'Lilin aroma', 'Dompet kain',
         'Stiker bunga', 'Gantungan kunci', 'Pulpen gel', 'Kantong kado', 'Hiasan meja',
         'Pouch mini', 'Botol minum', 'Pembatas buku']

def generate(source, out):
    rng = np.random.default_rng(20261221)
    df = pd.read_csv(source, dtype={'code':str}, parse_dates=['date'])
    days = pd.date_range('2010-12-06', periods=364)
    wide = df.pivot(index='date',columns='code',values='units').reindex(days).fillna(0)
    count = (wide>0).sum()
    dates = pd.date_range('2025-12-22',periods=364)
    rows, profiles = [], []
    for k,(label,lo,hi) in enumerate([('jarang',40,85),('sedang',120,165),('sering',215,295)]):
        codes = rng.choice(count[count.between(lo,hi)].index, 60, replace=False)
        for j in range(6):
            i = 6*k+j
            sku = f'SIM-{i+1:02d}'
            split = 'tuning' if j<2 else 'uji'
            pool = wide[codes[j*10:j*10+10]].to_numpy().T.reshape(-1,7)
            # Bootstrap entire Mon-Sun weeks. Limit wholesale extremes and rescale.
            cap = int(np.quantile(pool[pool>0], .98))
            draw = pool[rng.integers(len(pool),size=52)].reshape(-1)
            qty = rng.binomial(np.minimum(draw,cap).astype(int), .35)
            qty = np.where(draw>0,np.maximum(1,qty),0)
            price = int(rng.integers(4,61))*1000
            profiles.append([sku,NAMES[i],split,label,price,cap,round((pool>0).mean(),5),
                             round((qty>0).mean(),5),round(qty.mean(),3)])
            for day,v in zip(dates,qty):
                rows.append([str(day.date()),sku,int(v),int(v)*price])
    out.mkdir(parents=True,exist_ok=True)
    pd.DataFrame(profiles,columns=['sku','produk','kelompok','frekuensi','harga_rp','batas_asli_p98',
        'p_terjual_sumber','p_terjual_simulasi','rata_unit']).to_csv(out/'produk.csv',index=False)
    pd.DataFrame(rows,columns=['date','sku','quantity','revenue']).to_csv(out/'simulasi.csv',index=False)

def init(path):
    global old, base
    spec = importlib.util.spec_from_file_location('fase2',path)
    old = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(old)
    base = old.CANDIDATES

def trial(task):
    sku,group,rows,n,h,profile = task
    mod = forecast if profile in ('F3','ringan_uji') else old
    if mod is old:
        config = GRID[profile]
        old.CANDIDATES = base
        if config:
            override = dict(zip(['n_estimators','max_depth','learning_rate','min_child_weight','reg_lambda'],config))
            old.CANDIDATES = [(name,cols,{**params,**override} if name=='regularized' else params)
                              for name,cols,params in base]
    else:
        # Independent worker process. Reset before each production trial.
        forecast.CANDIDATES = base
        if profile == 'ringan_uji':
            override = dict(zip(['n_estimators','max_depth','learning_rate','min_child_weight','reg_lambda'], GRID['ringan']))
            forecast.CANDIDATES = [(name,cols,{**params,**override} if name=='regularized' else params)
                                   for name,cols,params in base]
    t = time.perf_counter()
    result = mod.train({'rows':rows[:n], 'horizon':h})
    elapsed = time.perf_counter()-t
    future = rows[n:n+h]
    assert [p['date'] for p in result['predictions']] == [r['date'] for r in future]
    y = np.array([r['quantity'] for r in future])
    q = np.array([p['quantity'] for p in result['predictions']])
    assert np.isfinite(q).all() and min(q)>=0
    weekly = np.resize([r['quantity'] for r in rows[n-7:n]],h)
    return [sku,group,n,h,profile,result['metrics']['experiment']['selected'],round(elapsed,4),
            *[round(v,6) for v in (abs(q-y).mean(),np.sqrt(np.mean((q-y)**2)),(q-y).mean(),
            abs(weekly-y).mean(),abs(q-y).sum(),y.sum())]], [
            [sku,n,h,profile,r['date'],r['quantity'],pred,b] for r,pred,b in zip(future,q,weekly)]

def benchmark(path, out, mode):
    profiles = pd.read_csv(out/'produk.csv')
    data = pd.read_csv(out/'simulasi.csv')
    tasks=[]
    for p in profiles.itertuples():
        if p.kelompok!=mode: continue
        rows = data.loc[data.sku==p.sku,['date','quantity']].to_dict('records')
        for n in ([244,304] if mode=='tuning' else [274,304,334]):
            for h in [7,14,30]:
                for profile in (GRID if mode=='tuning' else ['F2','ringan_uji','F3']):
                    tasks.append((p.sku,p.frekuensi,rows,n,h,profile))
    with ProcessPoolExecutor(3,initializer=init,initargs=(path,)) as pool, \
         (out/(mode+'.csv')).open('w',newline='') as f, (out/(mode+'_harian.csv')).open('w',newline='') as g:
        w,z = csv.writer(f),csv.writer(g)
        w.writerow(['sku','frekuensi','histori','horizon','profil','model','detik','mae','rmse','bias','mae_mingguan','total_galat_absolut','total_unit'])
        z.writerow(['sku','histori','horizon','profil','date','unit_simulasi','prediksi','mingguan'])
        for row,details in pool.map(trial,tasks):
            w.writerow(row); z.writerows(details); f.flush()

def paired_time(path, out):
    init(path)
    data = pd.read_csv(out/'simulasi.csv')
    with (out/'waktu.csv').open('w', newline='') as stream:
        writer = csv.writer(stream)
        writer.writerow(['sku','horizon','ulangan','F2_detik','F3_detik'])
        for sku in ['SIM-03','SIM-10','SIM-17']:
            rows = data.loc[data.sku==sku,['date','quantity']].to_dict('records')
            for h in (7,14,30):
                for i, order in enumerate([('F2','F3'),('F3','F2')], 1):
                    result = {key:trial((sku,'timing',rows,334,h,key))[0] for key in order}
                    assert result['F2'][7:] == result['F3'][7:]
                    writer.writerow([sku,h,i,result['F2'][6],result['F3'][6]])


if __name__=='__main__':
    mode,folder = sys.argv[1:3]
    if mode=='generate':
        generate(sys.argv[3],Path(folder))
    elif mode in ('tuning','uji','waktu'):
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp)/'phase2.py'
            src.write_bytes(subprocess.check_output(['git','show',REF+':backend/ml/forecast.py']))
            if mode == 'waktu':
                paired_time(src,Path(folder))
            else:
                benchmark(src,Path(folder),mode)
    else:
        raise SystemExit('Choose generate, tuning, uji or waktu')
