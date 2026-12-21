"""Derive aggregate-only retail profiles from Chen, D. Online Retail (UCI, CC BY 4.0).
Usage: python research/retail_profiles.py online+retail.zip daily.csv
"""
from collections import Counter
from datetime import date, timedelta
from io import BytesIO
import csv, sys, zipfile
from openpyxl import load_workbook

def extract(source, destination):
    first = date(2010, 12, 6)
    counts = Counter()
    with zipfile.ZipFile(source) as z:
        wb = load_workbook(BytesIO(z.read('Online Retail.xlsx')), read_only=True, data_only=True)
        for inv, code, _, qty, day, price, _, country in wb.active.iter_rows(min_row=2, values_only=True):
            if country != 'United Kingdom' or not str(inv).isdigit() or not str(code)[:5].isdigit():
                continue
            if not price or price <= 0 or not qty or qty <= 0:
                continue
            index = (day.date() - first).days
            if 0 <= index < 364:
                counts[str(code), index] += int(qty)
        wb.close()
    with open(destination, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['code', 'date', 'units'])
        for (code, i), n in sorted(counts.items()):
            w.writerow([code, first + timedelta(days=i), n])

if __name__ == '__main__':
    extract(*sys.argv[1:])
