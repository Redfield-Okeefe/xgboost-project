import argparse
from datetime import datetime
from pathlib import Path
from .engine import PATTERNS, DAYS, HORIZONS, SEEDS, build_scenarios, run_suite, write_report


def main():
    parser=argparse.ArgumentParser(description="Salestra XGBoost Testing Lab (offline)")
    parser.add_argument("--quick",action="store_true",help="6 pola, 90 hari, horizon 7, satu seed")
    parser.add_argument("--patterns",nargs="+",choices=PATTERNS)
    parser.add_argument("--days",nargs="+",type=int,choices=DAYS)
    parser.add_argument("--horizons",nargs="+",type=int,choices=HORIZONS)
    parser.add_argument("--seeds",nargs="+",type=int)
    parser.add_argument("--out",type=Path,default=None)
    args=parser.parse_args()
    cases=build_scenarios(args.patterns or tuple(PATTERNS),args.days or ((90,) if args.quick else DAYS),
                          args.horizons or ((7,) if args.quick else HORIZONS),args.seeds or ((42,) if args.quick else SEEDS))
    out=args.out or Path("testing_lab/runs")/datetime.now().strftime("%Y%m%d-%H%M%S-%f")
    if any((out/f).exists() for f in ("report.xlsx","results.json","scenarios.csv")):
        parser.error("Folder sudah berisi laporan; pilih folder baru.")
    def progress(i,total,r):
        print(f"[{i}/{total}] {r['id']} {r['status']}",flush=True)
    suite=run_suite(cases,progress)
    for path in write_report(suite,out):
        print(path)
    errors=sum(r["status"]!="ok" for r in suite["cases"])
    skipped=sum(r["status"]=="ok" and not r["holdout"]["available"] for r in suite["cases"])
    failed=sum(not c["passed"] for c in suite["edge_checks"])
    print(f"Skenario: {len(cases)} | Error: {errors} | Holdout tidak tersedia: {skipped} | Edge gagal: {failed}")
    return int(bool(errors or failed))


if __name__=="__main__":
    raise SystemExit(main())
