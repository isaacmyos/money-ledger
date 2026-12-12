#!/usr/bin/env python3
"""Round-2 review: rebuild the FY2025 city split (city government / other local public /
state government / everyone else) for Austin, Minneapolis and New York City from the cached
USAspending responses listed in data/raw-manifests/flows.json, and compare with data/flows.

Method (independent reading of the cached requests):
- type totals: sum of the "<type> <City> FY2025" category responses (by awarding agency for
  grants; the other types' responses), all results on one page;
- city government: union, by recipient_id, of every untagged "city government search" response;
  only recipients whose name contains the city's name are kept (NYC: "NEW YORK" or "NYC"), and
  name-search hits with "authority", "district", "commission", "corporation" or "Inc." are dropped;
  New York City uses only the five-county requests;
- the city recipients' tagged-state and tagged-public amounts (same union) are taken out of the
  "state government recipients" and "local, tribal, regional and authority recipients" totals;
- everyone else = total - the other three.
"""
import json, os, re, sys
from decimal import Decimal

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
MAN = json.load(open(os.path.join(ROOT, "data/raw-manifests/flows.json")))["entries"]

def load(e):
    return json.load(open(os.path.join(ROOT, e["path"])), parse_float=Decimal)

GEO = {"New York City": '"county":"061"'}

def entries(prefix):
    city = next((c for c in GEO if c in prefix), None)
    out = [e for e in MAN if e["label"].startswith(prefix)]
    if city:  # New York City: only the five-county requests (review M5 fix)
        out = [e for e in out if GEO[city] in e["label"]]
    return out

def city(pid, label, key):
    site = json.load(open(os.path.join(ROOT, f"data/flows/{pid}.json")))
    tot = {}
    for t, pre in (("grants", f"grants {label} FY2025, by awarding agency;"),
                   ("loans", f"loans {label} FY2025;"), ("contracts", f"contracts {label} FY2025;"),
                   ("other_financial_assistance", f"other_financial_assistance {label} FY2025;")):
        es = entries(pre)
        assert len(es) == 1, (pre, len(es))
        d = load(es[0])
        assert not d.get("page_metadata", {}).get("hasNext"), pre
        tot[t] = sum(Decimal(str(r["amount"])) for r in d["results"])
    total = sum(tot.values())
    def union(tag):
        seen = {}
        for e in entries(f"all awards to {label}: city government search"):
            lab = e["label"].split(";")[0]
            has_tag = lab.endswith("tagged state") or lab.endswith("tagged public")
            if (tag is None and has_tag) or (tag is not None and not lab.endswith("tagged " + tag)):
                continue
            for r in load(e)["results"]:
                name = r["name"] or ""
                if not re.search(key, name):
                    continue
                # name-matched recipients never count with these words after the city name
                if "search" in lab and not re.search(r"\(([A-Z0-9]{12} ?)+\)", lab) and re.search(r"AUTHORITY|DISTRICT|COMMISSION|CORPORATION|\bINC\b", name):
                    continue
                seen[r["recipient_id"]] = (r["name"], r["uei"], Decimal(str(r["amount"])))
        return seen
    cg = union(None)
    cs = union("state")
    cp = union("public")
    cg_amt = sum(v[2] for v in cg.values())
    st_all = sum(Decimal(str(r["aggregated_amount"])) for r in load(entries(f"all awards to {label}: state government recipients;")[0])["results"])
    lp_all = sum(Decimal(str(r["aggregated_amount"])) for r in load(entries(f"all awards to {label}: local, tribal, regional and authority recipients;")[0])["results"])
    st = st_all - sum(v[2] for k, v in cs.items() if k in cg)
    lp = lp_all - sum(v[2] for k, v in cp.items() if k in cg)
    else_ = total - cg_amt - st - lp
    mine = {"grants": tot["grants"], "loans": tot["loans"], "contracts": tot["contracts"],
            "other_financial_assistance": tot["other_financial_assistance"], "total": total,
            "city_government": cg_amt, "other_local_public": lp, "state_government": st, "everyone_else": else_}
    s = dict(site["byType"]); s.update(site["byRecipient"]["rows"])
    print(f"\n{site['name']} (pop {site['population']['value']:,})")
    print("| Field | Recomputed ($) | Site ($) | Result |\n|---|---:|---:|---|")
    for k, v in mine.items():
        sv = s.get(k)
        res = "exact" if abs(int(v.to_integral_value()) - sv) <= 2 else f"DIFF {int(v) - sv:+,}"
        print(f"| {k} | {int(v.to_integral_value()):,} | {sv:,} | {res} |")
    pp = float(cg_amt) / site["population"]["value"]
    print(f"city government per resident: {pp:.2f}")
    site_r = {(r["uei"], r["name"]): r["amount"] for r in site["byRecipient"]["cityGovernmentRecipients"]}
    mine_r = {(v[1], v[0]): int(v[2].to_integral_value()) for v in cg.values()}
    for k in sorted(set(site_r) | set(mine_r)):
        if abs(site_r.get(k, 0) - mine_r.get(k, 0)) > 1:
            print("  recipient differs:", k, "site", site_r.get(k), "mine", mine_r.get(k))

def main():
    city("4805000", "Austin", r"AUSTIN")
    city("2743000", "Minneapolis", r"MINNEAPOLIS")
    city("3651000", "New York City", r"NEW YORK|NYC")

if __name__ == "__main__":
    main()
