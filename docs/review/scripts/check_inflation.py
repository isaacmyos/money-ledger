"""Recompute displayed inflation-adjusted figures from the raw BLS CPI-U responses.
Usage: python3 -I check_inflation.py <repo>"""
import sys, json, glob
REPO = sys.argv[1]
cpi = {}
for p in glob.glob(f"{REPO}/data/raw/prices/*.json"):
    for s in json.load(open(p))["Results"]["series"]:
        for d in s["data"]:
            if d["period"].startswith("M") and d["period"] != "M13" and d["value"] not in ("-", ""):
                cpi[(int(d["year"]), int(d["period"][1:]))] = float(d["value"])
def fy_avg(fy, start_month):
    # fiscal year ending in `fy` that starts in `start_month` (1 = calendar year)
    months = []
    y, m = (fy - 1, start_month) if start_month != 1 else (fy, 1)
    for _ in range(12):
        months.append((y, m)); m += 1
        if m == 13: y, m = y + 1, 1
    vals = [cpi[k] for k in months if k in cpi]
    return sum(vals) / len(vals), len(vals)
cases = [
    # (label, nominal, fy, base_fy, start_month, displayed)
    ("MN state govt spending per resident FY2012 in FY2024 $", 33031089000 / 5388902, 2012, 2024, 7, 8338.28),
    ("MN state govt spending per resident FY2023 in FY2024 $", 55958714000 / 5752998, 2023, 2024, 7, 10047.72),
    ("MN state govt spending total FY2019 in FY2024 $", 44327491000, 2019, 2024, 7, 54181527166.16),
    ("Federal net outlays FY2020 in FY2026 $", 6551872254654, 2020, 2026, 10, 8399135595513.06),
    ("Federal net outlays FY2023 in FY2026 $", 6134432040451, 2023, 2026, 10, 6712194310660.84),
]
print("| Figure | Nominal | CPI FY avg (months) | CPI base FY avg (months) | Recomputed | Displayed | Result |\n|---|---:|---:|---:|---:|---:|---|")
for lab, nom, fy, base, sm, shown in cases:
    a, na = fy_avg(fy, sm); b, nb = fy_avg(base, sm)
    v = nom * b / a
    ok = "match" if abs(v - shown) / shown < 5e-6 else f"off by {v - shown:+,.2f}"
    print(f"| {lab} | {nom:,.2f} | {a:.3f} ({na}) | {b:.3f} ({nb}) | {v:,.2f} | {shown:,.2f} | {ok} |")
missing = [k for k in [(2025, m) for m in range(1, 13)] + [(2026, m) for m in range(1, 12)] if k not in cpi]
print("\nmonths missing in 2025-2026:", missing)
