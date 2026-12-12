#!/usr/bin/env python3
"""Round-2 review: rebuild FY2025 state federal flows from the cached USAspending
spending_by_geography responses (grants, loans, contracts, other financial assistance;
direct payments read only to confirm they are excluded), with vintage 2025 populations,
and compare with data/flows/<fips>.json and the federal page's state table order.
"""
import csv, html, json, os, re
from decimal import Decimal

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
MAN = json.load(open(os.path.join(ROOT, "data/raw-manifests/flows.json")))
TYPES = {"grants": "grants by state FY2025", "loans": "loans by state FY2025",
         "contracts": "contracts by state FY2025",
         "other_financial_assistance": "other_financial_assistance by state FY2025",
         "direct_payments": "direct_payments by state FY2025"}

ABBR = {"AL":"01","AK":"02","AZ":"04","AR":"05","CA":"06","CO":"08","CT":"09","DE":"10","DC":"11","FL":"12",
        "GA":"13","HI":"15","ID":"16","IL":"17","IN":"18","IA":"19","KS":"20","KY":"21","LA":"22","ME":"23",
        "MD":"24","MA":"25","MI":"26","MN":"27","MS":"28","MO":"29","MT":"30","NE":"31","NV":"32","NH":"33",
        "NJ":"34","NM":"35","NY":"36","NC":"37","ND":"38","OH":"39","OK":"40","OR":"41","PA":"42","RI":"44",
        "SC":"45","SD":"46","TN":"47","TX":"48","UT":"49","VT":"50","VA":"51","WA":"53","WV":"54","WI":"55","WY":"56"}

def raw(label):
    e = [e for e in MAN["entries"] if e["label"].startswith(label + ";")]
    assert len(e) == 1, (label, len(e))
    return json.load(open(os.path.join(ROOT, e[0]["path"])), parse_float=Decimal)["results"]

def main():
    pop = {}
    with open(os.path.join(ROOT, "data/raw/census/popest/NST-EST2025-ALLDATA.csv"), encoding="latin-1") as f:
        for r in csv.DictReader(f):
            if r["SUMLEV"] == "040":
                pop[r["STATE"]] = int(r["POPESTIMATE2025"])
    amounts = {t: {ABBR[x["shape_code"]]: x["aggregated_amount"] for x in raw(lbl) if x["shape_code"] in ABBR}
               for t, lbl in TYPES.items()}
    bad = 0
    mine_pp = {}
    for fips in sorted(ABBR.values()):
        d = json.load(open(os.path.join(ROOT, f"data/flows/{fips}.json")))
        tot = Decimal(0)
        for t in ("grants", "loans", "contracts", "other_financial_assistance"):
            a = amounts[t].get(fips, Decimal(0))
            tot += a
            if abs(int(a.to_integral_value()) - d["byType"][t]) > 1:
                bad += 1; print("DIFF", fips, t, d["byType"][t], a)
        if "direct_payments" in d["byType"] or abs(int(tot) - d["byType"]["total"]) > 2:
            bad += 1; print("DIFF total/dp", fips, d["byType"]["total"], tot)
        p = pop[fips]
        if p != d["population"]["value"]:
            bad += 1; print("DIFF pop", fips, d["population"]["value"], p)
        pp = round(float(tot) / p, 2)
        mine_pp[fips] = (pp, float(amounts["direct_payments"].get(fips, 0)) / p, d["name"])
        if abs(pp - d["perPerson"]["total"]) > 0.011:
            bad += 1; print("DIFF per person", fips, d["perPerson"]["total"], pp)
    print(f"51 states rebuilt; {bad} differences")
    order = sorted(mine_pp, key=lambda f: -mine_pp[f][0])
    print("Top 5 per resident (grants+loans+contracts+other):", [(mine_pp[f][2], mine_pp[f][0]) for f in order[:5]])
    print("Bottom 3:", [(mine_pp[f][2], mine_pp[f][0]) for f in order[-3:]])
    # does the federal page's state table carry any number equal to a with-direct-payments per-person figure?
    t = open(os.path.join(ROOT, "dist/federal/index.html")).read()
    txt = html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", t)))
    hits = []
    for f, (pp, dp, name) in mine_pp.items():
        with_dp = f"{pp + dp:,.0f}"
        if f"${with_dp}" in txt:
            hits.append((name, with_dp))
    print("Federal page figures equal to per-person totals including direct payments:", hits or "none")
    i = txt.find("per resident")
    print("Federal page, first 'per resident' context:", txt[i - 200:i + 500])

if __name__ == "__main__":
    main()
