#!/usr/bin/env python3
"""Round-2 review: recount findings per audit from the cached FAC rows and compare
with data/findings/<place>.json. A finding = distinct (report_id, reference_number);
a flag counts if any of its rows has Y.

Optional: --live <placeId,...> queries api.fac.gov/findings once per place (X-Api-Key
DEMO_KEY) and compares live counts too. Responses are saved under /tmp/r2/fac/.
"""
import glob, json, os, subprocess, sys, collections, urllib.parse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
RAWF = os.path.join(ROOT, "data/raw/findings")

def load_rows():
    rows = []
    for p in sorted(glob.glob(os.path.join(RAWF, "findings-p*.json"))):
        rows += json.load(open(p))
    return rows

def count(rows):
    by = collections.defaultdict(lambda: collections.defaultdict(dict))
    for r in rows:
        f = by[r["report_id"]][r["reference_number"]]
        for k in ("is_material_weakness", "is_significant_deficiency", "is_questioned_costs",
                  "is_repeat_finding", "is_modified_opinion"):
            f[k] = f.get(k, False) or r.get(k) == "Y"
    out = {}
    for rid, fs in by.items():
        out[rid] = {
            "findings": len(fs),
            "materialWeaknesses": sum(f["is_material_weakness"] for f in fs.values()),
            "significantDeficiencies": sum(f["is_significant_deficiency"] for f in fs.values()),
            "repeatFindings": sum(f["is_repeat_finding"] for f in fs.values()),
            "findingsWithQuestionedCosts": sum(f["is_questioned_costs"] for f in fs.values()),
            "modifiedOpinions": sum(f["is_modified_opinion"] for f in fs.values()),
        }
    return out

KEYS = ["findings", "materialWeaknesses", "significantDeficiencies", "repeatFindings",
        "findingsWithQuestionedCosts", "modifiedOpinions"]

def live(rids, tag):
    os.makedirs("/tmp/r2/fac", exist_ok=True)
    q = ("report_id=in.(" + ",".join(rids) + ")&select=report_id,reference_number,award_reference,"
         "is_material_weakness,is_significant_deficiency,is_questioned_costs,is_repeat_finding,"
         "is_modified_opinion&limit=20000")
    url = "https://api.fac.gov/findings?" + q
    out = f"/tmp/r2/fac/{tag}.json"
    if not os.path.exists(out):
        subprocess.run(["curl", "-sS", "--fail", "-H", "X-Api-Key: DEMO_KEY", "-o", out, url], check=True)
    return json.load(open(out))

def main():
    mine = count(load_rows())
    mism = 0
    total = 0
    places = {}
    for p in sorted(glob.glob(os.path.join(ROOT, "data/findings/*.json"))):
        if p.endswith("summary.json"):
            continue
        d = json.load(open(p))
        places[d["placeId"]] = d
        for a in d.get("audits", []):
            total += 1
            m = mine.get(a["reportId"], {k: 0 for k in KEYS})
            diff = {k: (a["counts"][k], m[k]) for k in KEYS if a["counts"][k] != m[k]}
            if diff:
                mism += 1
                print("DIFF", d["placeId"], d["name"], a["reportId"], diff)
    print(f"cache recount: {total} audits, {mism} differ from data/findings")
    if "--live" in sys.argv:
        ids = sys.argv[sys.argv.index("--live") + 1].split(",")
        print("| Place | Report | Site findings / MW / SD / repeat / QC / modified | Live FAC | Result |")
        print("|---|---|---|---|---|")
        for pid in ids:
            d = places[pid]
            rids = [a["reportId"] for a in d["audits"]]
            got = count(live(rids, pid))
            for a in d["audits"]:
                s = [a["counts"][k] for k in KEYS]
                l = [got.get(a["reportId"], {}).get(k, 0) for k in KEYS]
                print(f"| {d['name']} | {a['reportId']} | {' / '.join(map(str, s))} | {' / '.join(map(str, l))} | {'match' if s == l else 'DIFF'} |")

if __name__ == "__main__":
    main()
