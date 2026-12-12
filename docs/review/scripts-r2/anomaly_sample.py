#!/usr/bin/env python3
"""Round-2 review: check a random sample of rule-assigned anomaly causes against raw items.

Needs /tmp/r2/items.json from load_items.py. Reads tests/anomalies/allowlist.json and
data/places only for the case list, the site values and each city record's survey year.
Field membership: revenue by letter (T01, T09, T40, T41, other T; B; C; D; A except 90-94; U),
spending by Census 2-digit function code across E, F, G, J, L, M, Q, S (function -> field
taken from the E codes in data/mappings/census-general.json), I89 = interest.

For each case it prints: site before/after, recomputed before/after, the top-3 item changes,
the evidence string, and the share of the change from the item class the rule names.
Usage: python3 anomaly_sample.py [n] [seed]
"""
import json, os, random, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
I = json.load(open("/tmp/r2/items.json"))
M = json.load(open(os.path.join(ROOT, "data/mappings/census-general.json")))
FUNC = {}
for f, v in M.items():
    if f.startswith("spending."):
        for c in v["items"]:
            if c[0] == "E":
                FUNC[c[1:]] = f.split(".")[-1]
FUNC.setdefault("24", "fire")

def in_field(code, field):
    L, n = code[0], code[1:]
    if field == "revenue.total":
        return L in "TBCDU" or (L == "A" and n not in ("90", "91", "92", "93", "94"))
    if field == "spending.total":
        return (L in "EFG" and n not in ("90", "91", "92", "93", "94")) or L in "JLMQS" or code == "I89"
    if field == "debtOutstanding":
        return code in ("44T", "49U", "64V")
    key = field.split(".")[-1]
    if field.startswith("revenue."):
        return {
            "property_tax": code == "T01", "sales_tax": code == "T09",
            "individual_income_tax": code == "T40", "corporate_income_tax": code == "T41",
            "other_taxes": L == "T" and code not in ("T01", "T09", "T40", "T41"),
            "federal_aid": L == "B", "state_aid": L == "C", "local_aid": L == "D",
            "charges_fees": L == "A" and n not in ("90", "91", "92", "93", "94"),
            "other_revenue": L == "U",
        }[key]
    if code == "I89":
        return key == "interest_on_debt"
    if code == "J19":
        return key == "higher_education"
    if L in "EFGJLMQS" and n.isdigit():
        if n in ("90", "91", "92", "93", "94"):
            if L in "LM" or (L == "S"):
                return key == "other"
            return False
        fld = FUNC.get(n, "other")
        if L in "LM" and n == "89":
            return key == "other"
        return fld == key
    return False

def survey_year(place, fy, scope):
    if scope != "city_government":
        return fy
    d = json.load(open(os.path.join(ROOT, "data/places", place + ".json")))
    for r in d["records"]:
        if r["fiscalYear"] == fy:
            for n in r["notes"]:
                m = re.search(r"Census survey year (\d{4})", n)
                if m:
                    return int(m.group(1))

def items(place, scope, sy):
    if scope == "city_government":
        v = I["cities"][place].get(str(sy))
        return {c: a for c, (a, f) in v["items"].items()}, {c: f for c, (a, f) in v["items"].items()}
    return I["states"][place[:2]][scope].get(str(sy), {}), {}

def site_value(place, scope, fy, field):
    d = json.load(open(os.path.join(ROOT, "data/places", place + ".json")))
    for r in d["records"]:
        if r["fiscalYear"] == fy and r["scope"] == scope:
            if field == "debtOutstanding":
                v = r["debtOutstanding"]
            elif field in ("revenue.total", "spending.total"):
                v = r[field.split(".")[0]]["total"]
            else:
                a, _, k = field.split(".")
                v = r[a][_][k]
            return v.get("amount", v.get("kind"))

CLASS = {
    "rule:capital-outlay": lambda c: c[0] in "FG",
    "rule:federal-relief-2020-2024": lambda c: c[0] == "B",
    "rule:federal-aid": lambda c: c[0] == "B",
    "rule:state-local-aid": lambda c: c[0] in "CD",
    "rule:income-taxes": lambda c: c in ("T40", "T41"),
    "rule:taxes": lambda c: c[0] == "T",
    "rule:interest-earnings": lambda c: c == "U20",
    "rule:misc-revenue": lambda c: c[0] == "U",
    "rule:charges": lambda c: c[0] == "A",
    "rule:interest-paid": lambda c: c == "I89",
    "rule:pandemic-programs": lambda c: c[0] in "EJMQLS",
    "rule:medicaid-welfare": lambda c: bool(re.match(r"^(E7[4579]|[FG]7[79]|J6[78]|M6[78]|M79|S67)$", c)),
    "rule:borrowing": lambda c: c in ("49U", "64V"),
    "rule:census-imputed": None,
}

def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 15
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 20261212
    al = json.load(open(os.path.join(ROOT, "tests/anomalies/allowlist.json")))
    pool = []
    for g in al["groups"]:
        if g.get("checked") or g["cause"] == "unexplained":
            continue
        for k, ev in g["cases"].items():
            if k.endswith("revenue/spending"):
                continue
            pool.append((g["id"], g["cause"], k, ev))
    pool.sort()
    random.Random(seed).shuffle(pool)
    print(f"pool {len(pool)} rule-assigned change cases with a named cause; seed {seed}")
    for gid, cause, key, ev in pool[:n]:
        place, scope, fy, field = key.split("|")
        fy = int(fy)
        sy = survey_year(place, fy, scope)
        d = json.load(open(os.path.join(ROOT, "data/places", place + ".json")))
        fys = sorted(r["fiscalYear"] for r in d["records"] if r["scope"] == scope)
        pfy = fys[fys.index(fy) - 1]
        psy = survey_year(place, pfy, scope)
        a, af = items(place, scope, psy)
        b, bf = items(place, scope, sy)
        codes = [c for c in set(a) | set(b) if in_field(c, field)]
        before = sum(a.get(c, 0) for c in codes) * 1000
        after = sum(b.get(c, 0) for c in codes) * 1000
        deltas = sorted(((b.get(c, 0) - a.get(c, 0), c) for c in codes), key=lambda t: (-abs(t[0]), t[1]))
        deltas = [t for t in deltas if t[0]]
        total = sum(t[0] for t in deltas)
        test = CLASS.get(gid)
        if test:
            share = sum(t[0] for t in deltas if test(t[1])) / total if total else 0
        else:
            imp = sum(t[0] for t in deltas if "I" in (af.get(t[1], "") + bf.get(t[1], ""))) / total if total else 0
            ia = sum(1 for f in af.values() if f == "I") / max(len(af), 1)
            ib = sum(1 for f in bf.values() if f == "I") / max(len(bf), 1)
            share = f"imputed-change {imp:.2f}; imputed items before {ia:.2f}, after {ib:.2f}"
        sb = site_value(place, scope, pfy, field)
        sa = site_value(place, scope, fy, field)
        print(f"\n{key}  [{gid} -> {cause}]  surveys {psy}->{sy}")
        print(f"  site   {sb} -> {sa}")
        print(f"  mine   {before} -> {after}   match: {sb == before and sa == after}")
        print(f"  top    " + "; ".join(f"{c} {v/1000:+,.1f}M" for v, c in deltas[:4]))
        print(f"  evid   {ev}")
        print(f"  share of change from the rule's items: {share if isinstance(share, str) else round(share, 2)}")

if __name__ == "__main__":
    main()
