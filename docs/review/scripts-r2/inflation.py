#!/usr/bin/env python3
"""Round-2 review: fiscal-year CPI-U averages from the raw BLS responses, and adjusted
values recomputed and compared with numbers on built pages (dist/).

FY average = mean of the 12 monthly CUUR0000SA0 values in the fiscal year (months missing
from BLS are skipped, as data/prices/cpi-u.json says). adjusted = value * P(base) / P(year).
Also lists city records whose fiscal year starts before January 2011 (outside the CPI file).
"""
import glob, html, json, os, re
from decimal import Decimal, ROUND_HALF_UP

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))

def cpi():
    m = {}
    for p in glob.glob(os.path.join(ROOT, "data/raw/prices/*.json")):
        for s in json.load(open(p))["Results"]["series"]:
            for r in s["data"]:
                if r["period"].startswith("M") and r["period"] != "M13" and r["value"] not in ("-", ""):
                    m[(int(r["year"]), int(r["period"][1:]))] = Decimal(r["value"])
    return m

def fy_avg(m, end_year, end_month):
    months = []
    y, mo = end_year, end_month
    for _ in range(12):
        months.append((y, mo))
        mo -= 1
        if mo == 0:
            y, mo = y - 1, 12
    vals = [m[k] for k in months if k in m]
    missing = [k for k in months if k not in m]
    return (sum(vals) / len(vals) if vals else None), missing

def page_text(slug):
    t = open(os.path.join(ROOT, "dist", slug, "index.html")).read()
    return html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)))

def money(x, cents=False):
    q = Decimal("0.01") if cents else Decimal("1")
    return f"${x.quantize(q, rounding=ROUND_HALF_UP):,}"

def main():
    m = cpi()
    print("Missing BLS months 2011-2026:", sorted(k for k in [(y, mo) for y in range(2011, 2027) for mo in range(1, 13)] if k not in m and k <= (2026, 11)))
    cases = [("State FY2024 (Jul 2023-Jun 2024)", 2024, 6), ("State FY2023", 2023, 6),
             ("Federal FY2025 (Oct 2024-Sep 2025)", 2025, 9), ("Federal FY2026 (Oct 2025-Sep 2026)", 2026, 9),
             ("Calendar 2023 (Minneapolis FY2023)", 2023, 12), ("Calendar 2011", 2011, 12),
             ("Sep-year FY2012 (Oct 2011-Sep 2012)", 2012, 9), ("Sep-year FY2023", 2023, 9)]
    P = {}
    print("| Fiscal year | Months used | CPI-U average |\n|---|---:|---:|")
    for label, y, mo in cases:
        a, miss = fy_avg(m, y, mo)
        P[(y, mo)] = a
        print(f"| {label} | {12 - len(miss)} | {a:.4f} |")
    print()
    # 1. Minnesota state government spending per resident 2023 in fiscal 2024 dollars
    mn = page_text("mn")
    v = Decimal("9726.88") * P[(2024, 6)] / P[(2023, 6)]
    print("MN spending per resident FY2023 in FY2024 dollars:", money(v, True), "on page:", re.findall(r"2023 \$10,0\d\d(?:\.\d\d)?", mn)[:3])
    # 2. Minneapolis spending per resident 2011 (calendar) in FY2023 (calendar) dollars
    mp = page_text("mn/minneapolis")
    v2 = Decimal("937235000") / Decimal(387804) * P[(2023, 12)] / P[(2011, 12)]
    print("Minneapolis spending per resident 2011 in 2023 dollars:", money(v2), "on page:", re.findall(r"fiscal 2023 dollars 2011 \$[\d,]+", mp)[:1])
    # 3. Jacksonville spending FY2012 (Oct 2011-Sep 2012) in FY2023 dollars
    jx = json.load(open(os.path.join(ROOT, "data/places/1235000.json")))
    s12 = [r for r in jx["records"] if r["fiscalYear"] == 2012][0]["spending"]["total"]["amount"]
    v3 = Decimal(s12) * P[(2023, 9)] / P[(2012, 9)]
    jt = page_text("fl/jacksonville")
    print("Jacksonville spending FY2012 in FY2023 dollars:", money(v3), "(actual", f"${s12:,})", "on page:", re.findall(r"Spending, fiscal 2023 dollars 2011 Not reported 2012 \$[\d,]+", jt)[:1])
    # 4. federal page: total outlays FY2019 in FY2025 dollars
    fed = page_text("federal")
    v4 = Decimal("4446583636481") * P[(2025, 9)] / fy_avg(m, 2019, 9)[0]
    print("Federal outlays FY2019 in FY2025 dollars:", money(v4), "found on page:", money(v4) in fed)
    # records whose fiscal year begins before January 2011
    out = []
    for p in glob.glob(os.path.join(ROOT, "data/places/*.json")):
        d = json.load(open(p))
        if d["place"]["kind"] != "city":
            continue
        endm = d["place"]["fiscalYear"]["endMonth"]
        for r in d["records"]:
            if r["fiscalYear"] == 2011 and endm < 12:
                out.append((d["place"]["name"], endm))
    print(f"\nCity FY2011 records whose year starts before Jan 2011 (no CPI): {len(out)}:", sorted(out))

if __name__ == "__main__":
    main()
