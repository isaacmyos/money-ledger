"""Which DC fiscal year is Census's survey year? Compare Census DC state-and-local records with the
District's own ACFRs (Exhibit S-1E, Tax Revenues by Source, Governmental Funds, $ thousands).
ACFR values typed from:
  FY2023 ACFR: https://cfo.dc.gov/sites/default/files/dc/sites/ocfo/publication/attachments/FY%202023%20DC%20Annual%20Report_Financial%20Trends.pdf
  FY2024 ACFR: https://cfo.dc.gov/sites/default/files/dc/sites/ocfo/publication/attachments/FY%202024%20DC%20Annual%20Report_Financial%20Trends.pdf
Usage: python3 -I dc_year_check.py <repo>"""
import sys, json
REPO = sys.argv[1]
# DC fiscal year (ends Sept 30) -> (income and franchise taxes, sales and use taxes)
ACFR = {2017: (2512522, 1527120), 2018: (2641586, 1597939), 2019: (2941982, 1707745),
        2020: (3104933, 1317112), 2021: (3506271, 1310269), 2022: (4108313, 1814080),
        2023: (4174533, 2011790), 2024: (4271954, 2084662)}
d = json.load(open(f"{REPO}/data/places/11.json"))
print("| Census survey year | Census income taxes (T40+T41, $K) | ACFR same FY | diff | ACFR prior FY | diff | Census general sales ($K) | ACFR sales same FY | ratio | ACFR prior FY | ratio |")
print("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
for r in sorted(d["records"], key=lambda r: r["fiscalYear"]):
    y = r["fiscalYear"]
    if r["scope"] != "state_and_local" or y not in ACFR: continue
    b = r["revenue"]["bySource"]
    inc = (b["individual_income_tax"]["amount"] + b["corporate_income_tax"]["amount"]) // 1000
    sales = b["sales_tax"]["amount"] // 1000
    same, prior = ACFR[y], ACFR.get(y - 1)
    pi = f"{prior[0]:,} | {inc - prior[0]:+,}" if prior else " | "
    ps = f"{prior[1]:,} | {sales / prior[1]:.3f}" if prior else " | "
    print(f"| {y} | {inc:,} | {same[0]:,} | {inc - same[0]:+,} | {pi} | {sales:,} | {same[1]:,} | {sales / same[1]:.3f} | {ps} |")
