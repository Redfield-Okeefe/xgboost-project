"""Offline experiments using the exact production forecast function."""
from dataclasses import dataclass, asdict
from datetime import date, timedelta, datetime, timezone
from importlib.metadata import version
from itertools import product
from pathlib import Path
import hashlib
import json
import platform
import time

import numpy as np
import pandas as pd

from backend.ml.forecast import train, error_metrics, __file__ as model_path

PATTERNS = {
    "stable": "Stabil",
    "growth": "Meningkat",
    "decline": "Menurun",
    "seasonal": "Musiman mingguan",
    "spike": "Lonjakan",
    "irregular": "Tidak teratur",
}
DAYS = (90, 180, 365)
HORIZONS = (7, 14, 30)
SEEDS = (11, 42, 73)
START_DATE = date(2025, 1, 1)


@dataclass(frozen=True)
class Scenario:
    pattern: str
    days: int
    horizon: int
    seed: int

    def __post_init__(self):
        if self.pattern not in PATTERNS or self.days not in DAYS or self.horizon not in HORIZONS:
            raise ValueError("Skenario tidak didukung.")
        if not isinstance(self.seed, int) or not 0 <= self.seed <= 2**32-1:
            raise ValueError("Seed harus bilangan bulat nonnegatif 32 bit.")

    @property
    def id(self):
        return f"{self.pattern}-{self.days}-{self.horizon}-{self.seed}"


def build_scenarios(patterns=tuple(PATTERNS), days=DAYS, horizons=HORIZONS, seeds=SEEDS):
    return list(dict.fromkeys(Scenario(*args) for args in product(patterns, days, horizons, seeds)))


def generate_rows(pattern, length, seed):
    """One random stream per date: longer histories retain identical prefixes."""
    if pattern not in PATTERNS or not 1 <= length <= 400:
        raise ValueError("Pola atau panjang data tidak valid.")
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(length):
        day = START_DATE + timedelta(days=i)
        noise = rng.normal(0, 2)
        event = rng.random()
        size = rng.integers(12, 45)
        value = {
            "stable": 25 + noise,
            "growth": 12 + i*.13 + noise,
            "decline": 50 - i*.10 + noise,
            "seasonal": 17 + (15 if day.weekday() >= 5 else 0) + noise,
            "spike": 23 + noise + (size if event < .08 else 0),
            "irregular": 0 if event < .25 else 17 + size*.55 + noise*3,
        }[pattern]
        rows.append({"date": day.isoformat(), "quantity": max(0, int(round(value)))})
    return rows


def run_case(case, *, compare=False, imported=None):
    """Production train receives n days; a separately generated continuation is unseen."""
    rows = imported if imported is not None else generate_rows(case.pattern, case.days + case.horizon, case.seed)
    history = rows[:case.days]
    unseen = rows[case.days:]
    started = time.perf_counter()
    model = train({"rows": history, "horizon": case.horizon})
    pred = model["predictions"]
    if len(pred) != case.horizon or [p["date"] for p in pred] != [p["date"] for p in unseen]:
        raise RuntimeError("Tanggal atau panjang prediksi tidak cocok.")
    actual = np.array([p["quantity"] for p in unseen], dtype=float)
    predicted = np.array([p["quantity"] for p in pred], dtype=float)
    if not np.all(np.isfinite(predicted)) or np.any(predicted < 0):
        raise RuntimeError("Prediksi negatif atau tidak finite.")
    baseline = np.resize(np.array([p["quantity"] for p in history[-7:]], dtype=float), case.horizon)
    previous = {}
    old_values = []
    if compare:
        from research.archive.forecast_f5 import train as train_f5
        old = train_f5({"rows":history,"horizon":case.horizon})
        old_values = [p["quantity"] for p in old["predictions"]]
        previous = {"previous": error_metrics(actual,np.asarray(old_values))}
    m = model["metrics"]
    return {**asdict(case), "id": case.id, "status": "ok", "training_end": model["lastDataDate"],
            "elapsed_seconds": round(time.perf_counter()-started, 3), "selected": m["experiment"]["selected"],
            "experiment": m["experiment"], "holdout": m["horizonBacktest"],
            "one_step": {k:m[k] for k in ("mae","mape","rmse","wape","testCount","excludedZeros")},
            "external": {**previous, "selected": error_metrics(actual,predicted), "baseline": error_metrics(actual,baseline)},
            "future": [{"date": p["date"], "actual": int(a), "predicted": float(v), "baseline": float(b), **({"previous":old_values[i]} if compare else {})}
                       for i,(p,a,v,b) in enumerate(zip(pred,actual,predicted,baseline))],
            "history": history, "feature_importance": m["featureImportance"]}


def edge_checks():
    # These use the actual model entrypoint; positive control checks explicit zeros.
    rows = generate_rows("stable",90,42)
    cases = {
        "Tanggal hilang": rows[:20]+rows[21:],
        "Tanggal duplikat": rows+[rows[20]],
        "Kuantitas negatif": [{**rows[0],"quantity":-1}]+rows[1:],
        "Kuantitas kosong": [{**rows[0],"quantity":None}]+rows[1:],
        "Histori 89 hari": rows[:-1],
    }
    checks=[]
    for name, data in cases.items():
        try:
            train({"rows":data,"horizon":7})
            checks.append({"name":name,"passed":False,"detail":"Data invalid diterima."})
        except ValueError as exc:
            checks.append({"name":name,"passed":True,"detail":str(exc)})
        except Exception as exc:
            checks.append({"name":name,"passed":False,"detail":str(exc)})
    try:
        zero = train({"rows":[{**r,"quantity":0} for r in rows],"horizon":7})
        passed = zero["metrics"]["mape"] is None and zero["metrics"]["wape"] is None and all(
            p["quantity"] == 0 for p in zero["predictions"])
        checks.append({"name":"Seluruh aktual nol","passed":passed,"detail":"MAPE/WAPE tidak terdefinisi; prediksi nol."})
    except Exception as exc:
        checks.append({"name":"Seluruh aktual nol","passed":False,"detail":str(exc)})
    return checks


def run_suite(cases, progress=None, *, compare=False, imported=None):
    cases = list(dict.fromkeys(cases))
    if not cases or len(cases)>500:
        raise ValueError("Pilih 1–500 skenario.")
    started = time.perf_counter()
    results=[]
    for i,case in enumerate(cases,1):
        try:
            result=run_case(case, compare=compare, imported=imported)
        except Exception as exc:
            result={**asdict(case),"id":case.id,"status":"error","error":f"{type(exc).__name__}: {exc}"}
        results.append(result)
        if progress:
            progress(i,len(cases),result)
    checks=edge_checks()
    source=Path(model_path)
    return {"metadata":{"source":"csv" if imported else "synthetic","start_date":imported[0]["date"] if imported else START_DATE.isoformat(),
                        "created_utc":datetime.now(timezone.utc).isoformat(),
                        "forecast_sha256":hashlib.sha256(source.read_bytes()).hexdigest(),
                        "python":platform.python_version(),"xgboost":version("xgboost"),
                        "numpy":version("numpy"),"pandas":version("pandas"),
                        "sklearn":version("scikit-learn"),
                        "elapsed_seconds":round(time.perf_counter()-started,2),
                        "protocol":"Chronological validation + unseen final horizon. Previous = archived F5, selected = production single model." if compare else "Production chronological holdout + synthetic continuation."},
            "cases":results,"edge_checks":checks}


def report_frames(suite):
    entries=[]; forecasts=[]
    for c in suite["cases"]:
        row={k:c.get(k) for k in ("id","pattern","days","horizon","seed","status","error","selected","elapsed_seconds","training_end")}
        if c["status"]=="ok":
            row.update({"holdout_available":c["holdout"]["available"],"holdout_days":c["holdout"]["holdoutDays"],
                        "holdout_blocks":c["holdout"]["blocks"],"holdout_unused_days":c["holdout"]["unusedDays"],
                        "validation_horizon":c["experiment"].get("validationHorizon")})
            for scope,group in (("external",c["external"]),("holdout",c["holdout"])):
                for name in ("selected","previous","baseline") if scope=="external" else ("xgboost","original","alternative","baseline"):
                    for metric,value in group.get(name,{}).items():
                        row[f"{scope}_{name}_{metric}"]=value
            forecasts.extend({"id":c["id"],**r} for r in c["future"])
        entries.append(row)
    details=pd.DataFrame(entries)
    ok=details[details.status=="ok"]
    columns=["external_selected_mae","external_baseline_mae","external_selected_rmse","external_selected_mape","external_selected_wape","elapsed_seconds"]
    if "external_previous_mae" in ok:
        columns.append("external_previous_mae")
    for key in columns:
        if key not in ok:
            ok=ok.assign(**{key:np.nan})
    summary=ok.groupby(["pattern","days","horizon"],as_index=False).agg(
        runs=("id","size"),**{key:(key,"mean") for key in columns})
    return {"Summary":summary,"Scenarios":details,"Predictions":pd.DataFrame(forecasts),
            "Edge cases":pd.DataFrame(suite["edge_checks"]),
            "Metadata":pd.DataFrame(suite["metadata"].items(),columns=["key","value"])}


def excel_bytes(suite):
    from io import BytesIO
    from openpyxl.styles import Font, PatternFill
    from openpyxl.utils import get_column_letter
    buf=BytesIO()
    with pd.ExcelWriter(buf,engine="openpyxl") as writer:
        for name,frame in report_frames(suite).items():
            frame.to_excel(writer,sheet_name=name,index=False)
            sheet=writer.sheets[name]; sheet.freeze_panes="A2"; sheet.auto_filter.ref=sheet.dimensions
            for cell in sheet[1]:
                cell.fill=PatternFill("solid",fgColor="244B45"); cell.font=Font(color="FFFFFF",bold=True)
            for i,column in enumerate(frame.columns,1):
                sample=frame[column].astype(str).head(100)
                length=max([len(str(column)),*(len(v) for v in sample)])
                sheet.column_dimensions[get_column_letter(i)].width=min(48,max(12,length+2))
    return buf.getvalue()


def write_report(suite, destination):
    destination=Path(destination); destination.mkdir(parents=True,exist_ok=True)
    frames=report_frames(suite)
    files=[destination/"results.json",destination/"scenarios.csv",destination/"report.xlsx"]
    files[0].write_text(json.dumps(suite,ensure_ascii=False,allow_nan=False,indent=2),encoding="utf-8")
    frames["Scenarios"].to_csv(files[1],index=False,encoding="utf-8-sig")
    files[2].write_bytes(excel_bytes(suite))
    return files
