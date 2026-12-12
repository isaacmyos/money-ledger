"""Recompute state flows (FY2025) from cached USAspending spending_by_geography responses
("<type> by state FY2025"), plus per-person from the Census vintage 2025 state file.
Usage: python3 -I check_flows.py <repo>"""
import sys, json, csv
REPO = sys.argv[1]
man = json.load(open(f"{REPO}/data/raw-manifests/flows.json"))["entries"]
TYPES = ["grants", "direct_payments", "loans", "contracts", "other_financial_assistance"]
STATES = {"27": "MN", "06": "CA", "48": "TX", "38": "ND", "55": "WI"}
pop = {r["STATE"]: int(r["POPESTIMATE2025"]) for r in csv.DictReader(open(f"{REPO}/data/raw/census/popest/NST-EST2025-ALLDATA.csv", encoding="latin-1")) if r["SUMLEV"] == "040"}
by = {}
for t in TYPES:
    es = [e for e in man if e["label"].startswith(f"{t} by state FY2025")]
    assert len(es) >= 1, t
    for e in es:
        for r in json.load(open(f"{REPO}/{e['path']}"))["results"]:
            by.setdefault(r["shape_code"], {})[t] = r["aggregated_amount"]
print("| State | Field | Recomputed | Site | Result |\n|---|---|---:|---:|---|")
for fips, ab in STATES.items():
    f = json.load(open(f"{REPO}/data/flows/{fips}.json"))
    tot = 0
    for t in TYPES:
        v = round(by[ab][t]); tot += v
        s = f["byType"][t]
        print(f"| {ab} | {t} | {v:,} | {s:,} | {'exact' if v == s else f'diff {s - v:+,}'} |")
    s = f["byType"]["total"]
    print(f"| {ab} | total | {tot:,} | {s:,} | {'exact' if abs(tot - s) <= 2 else f'diff {s - tot:+,}'} |")
    pp = round(tot / pop[fips], 2); sp = f["perPerson"]["total"]
    print(f"| {ab} | total per person (pop {pop[fips]:,}) | {pp:,.2f} | {sp:,.2f} | {'exact' if abs(pp - sp) < 0.011 else 'DIFF'} |")
    print(f"| {ab} | population used | {pop[fips]:,} | {f['population']['value']:,} | {'exact' if pop[fips] == f['population']['value'] else 'DIFF'} |")
