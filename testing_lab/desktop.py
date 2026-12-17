"""CLI bridge for the Windows application. One process per experiment."""
import argparse
from dataclasses import dataclass
import json
from pathlib import Path
import sys
import pandas as pd
from backend.ml.forecast import series_from_rows
from .engine import PATTERNS, DAYS, SEEDS, HORIZONS, build_scenarios, run_suite, write_report


@dataclass(frozen=True)
class ImportedCase:
    days: int
    horizon: int
    pattern: str = "csv"
    seed: int = 0

    @property
    def id(self):
        return f"csv-{self.days}-{self.horizon}"


def read_csv(path, horizon):
    if path.stat().st_size>2_000_000:
        raise ValueError("CSV melebihi 2 MB.")
    frame=pd.read_csv(path,sep=None,engine="python",encoding="utf-8-sig",dtype=str)
    if set(frame.columns)!={"date","quantity"}:
        raise ValueError("Gunakan tepat dua kolom CSV: date,quantity untuk satu produk.")
    if not 90+horizon <= len(frame) <= 1800:
        raise ValueError(f"CSV memerlukan {90+horizon}–1800 hari termasuk periode pengujian.")
    if not frame.date.str.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}",na=False).all():
        raise ValueError("Gunakan tanggal YYYY-MM-DD.")
    if not frame.quantity.str.fullmatch(r"[0-9]{1,9}",na=False).all():
        raise ValueError("Jumlah harus bilangan bulat nonnegatif hingga 9 digit.")
    series=series_from_rows(frame.to_dict("records"))
    return [{"date":dt.date().isoformat(),"quantity":int(q)} for dt,q in series.items()]


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--mode",choices=["quick","full","custom"],default="quick")
    parser.add_argument("--pattern",choices=PATTERNS,default="stable")
    parser.add_argument("--days",type=int,choices=DAYS,default=180)
    parser.add_argument("--horizon",type=int,choices=HORIZONS,default=7)
    parser.add_argument("--seed",type=int,default=42)
    parser.add_argument("--csv",type=Path)
    args=parser.parse_args()
    if args.out.exists():
        parser.error("Pilih direktori keluaran baru.")
    imported=None
    if args.csv:
        try:
            imported=read_csv(args.csv,args.horizon)
        except Exception as exc:
            parser.error(f"CSV tidak valid: {exc}")
        cases=[ImportedCase(len(imported)-args.horizon,args.horizon)]
    elif args.mode=="full":
        cases=build_scenarios()
    elif args.mode=="custom":
        cases=build_scenarios([args.pattern],[args.days],[args.horizon],[args.seed])
    else:
        cases=build_scenarios(days=[90],horizons=[7],seeds=[42])
    def progress(i,total,result):
        print(json.dumps({"done":i,"total":total,"id":result["id"],"status":result["status"],
                          "error":result.get("error")}),flush=True)
    suite=run_suite(cases,progress,compare=True,imported=imported)
    write_report(suite,args.out)
    return int(any(c["status"]!="ok" for c in suite["cases"]) or
               any(not c["passed"] for c in suite["edge_checks"]))


if __name__=="__main__":
    sys.exit(main())
