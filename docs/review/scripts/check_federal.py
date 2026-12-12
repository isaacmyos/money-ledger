"""Independent check of federal receipts, outlays, functions and debt held by the public
from the cached Fiscal Data API responses (matched to the manifest by sha256).
Usage: python3 -I check_federal.py <repo>"""
import sys, json, hashlib, glob, decimal
REPO = sys.argv[1]
man = json.load(open(f"{REPO}/data/raw-manifests/federal.json"))["entries"]
by_sha = {}
for p in glob.glob(f"{REPO}/data/raw/federal/*.raw"):
    by_sha[hashlib.sha256(open(p, "rb").read()).hexdigest()] = p
def load(label):
    e = [e for e in man if e["label"] == label][0]
    return json.load(open(by_sha[e["sha256"]]))["data"]
us = json.load(open(f"{REPO}/data/places/us.json"))
recs = {r["fiscalYear"]: r for r in us["records"]}
print("| FY | Line | Treasury (API, $) | Site ($) | Result |\n|---|---|---:|---:|---|")
FUN = {"National Defense": "national_defense", "Social Security": "social_security", "Net Interest": "net_interest", "Medicare": "medicare", "Health": "health"}
for fy in (2019, 2023, 2025):
    rows = load(f"MTS Table 9, September {fy} report (full fiscal year {fy})")
    rec = recs[fy]
    # Totals: receipts and outlays rows
    totals = [r for r in rows if r["classification_desc"].strip() == "Total" and r["record_type_cd"] == "SL"]
    rcpt, outl = totals[0:1], totals[1:2]
    for lab, rr, site in (("receipts", rcpt, rec["revenue"]["total"]["amount"]), ("outlays", outl, rec["spending"]["total"]["amount"])):
        v = round(decimal.Decimal(rr[0]["current_fytd_rcpt_outly_amt"])) if rr else None
        print(f"| {fy} | total {lab} | {v:,} | {site:,} | {'exact' if v == site else 'DIFF'} |")
    for desc, key in FUN.items():
        rr = [r for r in rows if r["classification_desc"].strip() == desc]
        v = round(decimal.Decimal(rr[0]["current_fytd_rcpt_outly_amt"]))
        site = rec["spending"]["byFederalFunction"][key]["amount"]
        print(f"| {fy} | {desc} | {v:,} | {site:,} | {'exact' if v == site else 'DIFF'} |")
    mspd = load(f"MSPD Table 1, September {fy}")
    tot = [r for r in mspd if r["security_type_desc"].strip() == "Total Public Debt Outstanding"]
    v = round(decimal.Decimal(tot[0]["debt_held_public_mil_amt"]) * 1_000_000)
    site = rec["debtOutstanding"]["amount"]
    print(f"| {fy} | debt held by the public (MSPD T1, $M x 1e6) | {v:,} | {site:,} | {'exact' if v == site else f'diff {site - v:+,}'} |")
    pop = us["place"]["population"].get(str(fy))
    print(f"| {fy} | population used | | {pop:,} | |")
