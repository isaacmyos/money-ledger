#!/usr/bin/env python3
"""Round-2 review: rerun the anomaly scan described in docs/data-anomalies.md on data/places
(own code) and compare the case set with tests/anomalies/allowlist.json. Also counts cases
by field and year, to look for one category jumping in many places in the same year."""
import collections, glob, json, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))

def val(f):
    return f["amount"] if f and f.get("kind") == "value" else None

def fields(r):
    out = {"revenue.total": val(r["revenue"]["total"]), "spending.total": val(r["spending"]["total"]),
           "debtOutstanding": val(r["debtOutstanding"])}
    for k, v in r["revenue"]["bySource"].items():
        out[f"revenue.bySource.{k}"] = val(v)
    for k, v in r["spending"]["byFunction"].items():
        out[f"spending.byFunction.{k}"] = val(v)
    return out

def main():
    al = json.load(open(os.path.join(ROOT, "tests/anomalies/allowlist.json")))
    listed = {k for g in al["groups"] for k in g["cases"]}
    mine = set()
    for p in glob.glob(os.path.join(ROOT, "data/places/*.json")):
        d = json.load(open(p))
        kind = d["place"]["kind"]
        if kind not in ("state", "city"):
            continue
        floor = 50_000_000 if kind == "state" else 10_000_000
        by = collections.defaultdict(list)
        for r in d["records"]:
            by[r["scope"]].append(r)
        for scope, recs in by.items():
            recs.sort(key=lambda r: r["fiscalYear"])
            for a, b in zip(recs, recs[1:]):
                fa, fb = fields(a), fields(b)
                for k in fb:
                    x, y = fa.get(k), fb.get(k)
                    if x is None or y is None:
                        continue
                    if abs(y - x) > 0.25 * abs(x) and abs(y - x) > floor:
                        mine.add(f"{d['place']['id']}|{scope}|{b['fiscalYear']}|{k}")
            for r in recs:
                rv, sp = val(r["revenue"]["total"]), val(r["spending"]["total"])
                if rv and sp and not (0.75 <= rv / sp <= 1.35):
                    mine.add(f"{d['place']['id']}|{scope}|{r['fiscalYear']}|revenue/spending")
    print("scan cases:", len(mine), "allowlist cases:", len(listed))
    print("in scan, not allowlisted:", sorted(mine - listed)[:20], len(mine - listed))
    print("allowlisted, not in scan:", sorted(listed - mine)[:20], len(listed - mine))

if __name__ == "__main__":
    main()
