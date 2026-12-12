#!/usr/bin/env python3
"""Round-2 review: recompute data/transparency/scores.json from the 51 evidence files,
following docs/transparency-criteria.md only (no pipeline code).

Rules (from the doc):
- yes 1, partial 0.5, no 0; unknown left out of earned and possible.
- c3 days: <=31 -> 1, <=92 -> 0.5, else 0.  c4 years: >=10 -> 1, >=5 -> 0.5, else 0.
- c8 days: <=180 -> 1, <=270 -> 0.5, else 0.
- c11: on time 1; late but within 365 days and the next audit not overdue 0.5; else 0.
  "yes" = on time. For "no", days and next-audit status come from
  data/transparency/fac-single-audit.json (latest entry for the place).
- Volcker Alliance values (evidence URL on volckeralliance.org) count at half weight.
- score = 100 * earned / possible, 1 decimal; rank only if known >= 14; equal scores share a rank.
- bands: 90+ very high (4), 80-89.9 high (3), 70-79.9 middle (2), 60-69.9 low (1), <60 very low (0).
Also checks criterion 8 and 11 arithmetic against the dates in the notes / FAC file.
"""
import datetime as dt, glob, json, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
TD = os.path.join(ROOT, "data/transparency")
CATS = {"money": [1, 2, 3, 4, 5, 10], "budgets": [6, 7, 13, 16], "audits": [8, 9, 11],
        "debt": [14, 15], "open": [12]}

def fac_latest():
    d = json.load(open(os.path.join(TD, "fac-single-audit.json")))
    out = {}
    for e in d["entries"]:
        if e.get("placeKind") == "state" and e.get("latest"):
            out[e["fips"]] = e
    return out, d["entries"]

def points(c, v, fac):
    if v == "unknown" or v is None:
        return None
    if c == 3:
        return 1 if v <= 31 else 0.5 if v <= 92 else 0
    if c == 4:
        return 1 if v >= 10 else 0.5 if v >= 5 else 0
    if c == 8:
        return 1 if v <= 180 else 0.5 if v <= 270 else 0
    if c == 11:
        if v == "yes":
            return 1
        if fac and fac["days"] <= 365 and not fac.get("nextAuditOverdueNotFiled"):
            return 0.5
        return 0
    return {"yes": 1, "partial": 0.5, "no": 0}[v]

def band(s):
    return 4 if s >= 90 else 3 if s >= 80 else 2 if s >= 70 else 1 if s >= 60 else 0

def r1(x):
    # round half up to one decimal
    return float(f"{x + 1e-9:.1f}")

def main():
    fac, entries = fac_latest()
    site = {p["fips"]: p for p in json.load(open(os.path.join(TD, "scores.json")))["places"]}
    mine = {}
    arith = []
    for f in sorted(glob.glob(os.path.join(TD, "[0-9][0-9].json"))):
        fips = os.path.basename(f)[:2]
        ev = {e["criterion"]: e for e in json.load(open(f))}
        crit = []
        for c in range(1, 17):
            e = ev.get(c)
            p = points(c, e["value"], fac.get(fips)) if e else None
            w = 0.5 if e and "volckeralliance.org" in e["url"] else 1
            crit.append((c, p, w))
        known = [(c, p, w) for c, p, w in crit if p is not None]
        earned = sum(p * w for c, p, w in known)
        poss = sum(w for c, p, w in known)
        score = r1(100 * earned / poss)
        cats = {k: (r1(100 * sum(p * w for c, p, w in known if c in v) / sum(w for c, p, w in known if c in v))
                    if any(c in v for c, _, _ in known) else None) for k, v in CATS.items()}
        mine[fips] = {"score": score, "known": len(known), "band": band(score), "cats": cats,
                      "crit": {c: (p, w) for c, p, w in crit}}
        # criterion 8 arithmetic: dates in the note
        e8 = ev.get(8)
        if e8 and isinstance(e8["value"], int):
            arith.append(("c8", fips, e8["value"], e8["note"]))
        e11 = ev.get(11)
        if e11 and fips in fac:
            fe = fac[fips]
            days = (dt.date.fromisoformat(fe["accepted"]) - dt.date.fromisoformat(fe["fyEnd"])).days
            y, m = int(fe["fyEnd"][:4]), int(fe["fyEnd"][5:7])
            m2, y2 = (m + 9 - 1) % 12 + 1, y + (m + 9 - 1) // 12
            last = (dt.date(y2 + (m2 // 12), m2 % 12 + 1, 1) - dt.timedelta(days=1))
            ontime = dt.date.fromisoformat(fe["accepted"]) <= last
            arith.append(("c11", fips, e11["value"], fe["fyEnd"], fe["accepted"], days, fe["days"],
                          last.isoformat(), fe["deadline"], ontime, fe["onTime"], fe.get("nextAuditOverdueNotFiled")))
    # ranks
    ranked = sorted([f for f in mine if mine[f]["known"] >= 14], key=lambda f: -mine[f]["score"])
    for f in mine:
        mine[f]["rank"] = None
    for f in ranked:
        mine[f]["rank"] = 1 + sum(1 for g in ranked if mine[g]["score"] > mine[f]["score"])
    diffs = 0
    for f in sorted(mine):
        m, s = mine[f], site.get(f)
        sc = {c["id"]: c["score"] for c in s["categories"]}
        scrit = {c["criterion"]: (c["points"], c["weight"]) for c in s["criteria"]}
        problems = []
        if m["score"] != s["score"]: problems.append(f"score {s['score']} vs {m['score']}")
        if m["known"] != s["known"]: problems.append(f"known {s['known']} vs {m['known']}")
        if m["rank"] != s.get("rank"): problems.append(f"rank {s.get('rank')} vs {m['rank']}")
        if m["band"] != s["band"]: problems.append(f"band {s['band']} vs {m['band']}")
        for k, v in m["cats"].items():
            if v != sc.get(k): problems.append(f"cat {k} {sc.get(k)} vs {v}")
        for c, pw in m["crit"].items():
            if pw[0] is None and c not in scrit: continue
            if scrit.get(c) != pw: problems.append(f"c{c} {scrit.get(c)} vs {pw}")
        if problems:
            diffs += 1
            print("DIFF", f, "; ".join(problems))
    print(f"{len(mine)} places recomputed; {diffs} differ from scores.json; ranked {len(ranked)}")
    print("\nTop and bottom (mine):")
    for f in ranked[:6] + ranked[-4:]:
        print(f, mine[f]["score"], mine[f]["rank"], mine[f]["known"])
    with open("/tmp/r2/transparency_arith.json", "w") as fh:
        json.dump(arith, fh, indent=0)
    bad11 = [a for a in arith if a[0] == "c11" and (a[5] != a[6] or a[9] != a[10] or a[7] != a[8] or (a[2] == "yes") != (a[10] and not a[11]))]
    print("\ncriterion 11 rows checked:", sum(1 for a in arith if a[0] == "c11"), "problems:", len(bad11))
    for a in bad11: print("  ", a)

if __name__ == "__main__":
    main()
