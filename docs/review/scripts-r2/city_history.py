#!/usr/bin/env python3
"""Round-2 review: recompute city history from Census Individual Unit Files.

Independent of pipeline code. For each city and survey year it finds the
type-2 (municipal) government by FIPS state + place in the directory, sums
items with Census letter rules, and compares with data/places/<id>.json.

Usage: python3 city_history.py [years...]   (default 2012 2016 2020)
Unzips into /tmp/r2/u/<year> if needed.
"""
import csv, json, os, sys, zipfile, glob

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
RAW = os.path.join(ROOT, "data/raw/cities")
TMP = "/tmp/r2/u"

# placeId, name, fips state, place, population geography (place or county fips)
CITIES = [
    ("2743000", "Minneapolis", "27", "43000", ("place", "43000")),
    ("3651000", "New York", "36", "51000", ("place", "51000")),
    ("1714000", "Chicago", "17", "14000", ("place", "14000")),
    ("4835000", "Houston", "48", "35000", ("place", "35000")),
    ("1235000", "Jacksonville", "12", "35000", ("county", "031")),
    ("0820000", "Denver", "08", "20000", ("place", "20000")),
    ("4748000", "Memphis", "47", "48000", ("place", "48000")),
    ("5363000", "Seattle", "53", "63000", ("place", "63000")),
]

def unit_files(year):
    d = os.path.join(TMP, str(year))
    if not os.path.isdir(d):
        z = [f for f in glob.glob(os.path.join(RAW, f"{year}*ndividual*nit*.zip"))]
        assert len(z) == 1, z
        zipfile.ZipFile(z[0]).extractall(d)
    files = glob.glob(os.path.join(d, "**", "*"), recursive=True)
    dat = [f for f in files if "FinEstDAT" in f][0]
    dirf = [f for f in files if os.path.basename(f).startswith(("Fin_GID", "Fin_PID"))][0]
    return dat, dirf

def find_gov(dirf, st, place, year):
    hits = []
    with open(dirf, encoding="latin-1") as f:
        for line in f:
            if year <= 2016:
                gid, name = line[0:14], line[14:78].strip()
                fst, fpl = line[113:115], line[118:123]
                fye = line[147:151]
                typ = gid[2]
            else:
                gid, name = line[0:12], line[12:76].strip()
                fst, fpl = gid[0:2], line[111:116]
                fye = line[140:144]
                typ = gid[2]
            if typ == "2" and fst == st and fpl == place:
                hits.append((gid, name, fye))
    return hits

def items_for(dat, gid):
    out = {}
    L = len(gid)
    with open(dat, encoding="latin-1") as f:
        for line in f:
            if line[:L] == gid:
                code = line[L:L + 3]
                amt = int(line[L + 3:L + 15])
                out[code] = out.get(code, 0) + amt
    return out

UTIL = {"90", "91", "92", "93", "94"}

def general_revenue(it):
    s = 0
    for c, a in it.items():
        L, n = c[0], c[1:]
        if L in "TBCDU":
            s += a
        elif L == "A" and n not in UTIL:
            s += a
    return s

def general_expenditure(it):
    s = 0
    for c, a in it.items():
        L, n = c[0], c[1:]
        if L in "EFG" and n not in UTIL:
            s += a
        elif L in "JLMQS":
            s += a
        elif c == "I89":
            s += a
    return s

def debt(it):
    return sum(a for c, a in it.items() if c in ("44T", "49U", "64V"))

def police(it):
    return sum(a for c, a in it.items() if c[1:] == "62" and c[0] in "EFGLM")

def fed(it):
    return sum(a for c, a in it.items() if c[0] == "B")

def prop(it):
    return it.get("T01", 0)

def pops():
    p = {}
    with open(os.path.join(RAW, "sub-est2020int.csv"), encoding="latin-1") as f:
        for r in csv.DictReader(f):
            for y in range(2010, 2020):
                if r["SUMLEV"] == "162":
                    p[("place", r["STATE"], r["PLACE"], y)] = int(r[f"POPESTIMATE{y}"])
                elif r["SUMLEV"] == "050":
                    p[("county", r["STATE"], r["COUNTY"], y)] = int(r[f"POPESTIMATE{y}"])
    with open(os.path.join(RAW, "sub-est2025.csv"), encoding="latin-1") as f:
        for r in csv.DictReader(f):
            for y in range(2020, 2026):
                if r["SUMLEV"] == "162":
                    p[("place", r["STATE"], r["PLACE"], y)] = int(r[f"POPESTIMATE{y}"])
                elif r["SUMLEV"] == "050":
                    p[("county", r["STATE"], r["COUNTY"], y)] = int(r[f"POPESTIMATE{y}"])
    return p

def site_val(field):
    if field is None:
        return None
    if field.get("kind") == "value":
        return field["amount"] // 1000 if field["amount"] % 1000 == 0 else field["amount"] / 1000
    return field.get("kind")

def main():
    years = [int(a) for a in sys.argv[1:]] or [2012, 2016, 2020]
    P = pops()
    rows = []
    for year in years:
        dat, dirf = unit_files(year)
        for pid, name, st, pl, (gk, gcode) in CITIES:
            hits = find_gov(dirf, st, pl, year)
            if len(hits) != 1:
                print(f"{name} {year}: {len(hits)} matches {hits}")
                continue
            gid, gname, fye = hits[0]
            it = items_for(dat, gid)
            end_month = int(fye[:2])
            fy = year if end_month <= 6 else year - 1
            d = json.load(open(os.path.join(ROOT, "data/places", pid + ".json")))
            rec = [r for r in d["records"] if r["fiscalYear"] == fy]
            if len(rec) != 1:
                print(f"{name} {year}: site has {len(rec)} records for FY{fy}")
                continue
            r = rec[0]
            mine = {
                "revenue.total": general_revenue(it),
                "spending.total": general_expenditure(it),
                "debt": debt(it),
                "property_tax": prop(it),
                "federal_aid": fed(it),
                "police": police(it),
            }
            site = {
                "revenue.total": site_val(r["revenue"]["total"]),
                "spending.total": site_val(r["spending"]["total"]),
                "debt": site_val(r["debtOutstanding"]),
                "property_tax": site_val(r["revenue"]["bySource"]["property_tax"]),
                "federal_aid": site_val(r["revenue"]["bySource"]["federal_aid"]),
                "police": site_val(r["spending"]["byFunction"]["police"]),
            }
            popkey = (gk, st, gcode if gk == "county" else pl, fy)
            mypop = P.get(popkey)
            sitepop = d["place"]["population"].get(str(fy))
            for k in mine:
                sv = site[k]
                res = "exact" if sv == mine[k] else f"DIFF ({sv})"
                per_m = mine[k] * 1000 / mypop if mypop else None
                rows.append((name, year, fy, gid, fye, k, mine[k], sv, res, per_m))
            rows.append((name, year, fy, gid, fye, "population", mypop, sitepop,
                         "exact" if mypop == sitepop else "DIFF", None))
            # codes in the record outside both totals and not utility/insurance/debt
            unknown = sorted(c for c in it if c[0] not in "TBCDUAEFGJLMQSIXYWZ" and c[1:] not in ("T", "U", "V"))
            if unknown:
                print(f"{name} {year}: codes not classified: {unknown}")
    print("| City | Survey | FY | Census ID | FYE | Field | Recomputed ($K) | Site ($K) | Result | Per person ($) |")
    print("|---|---|---|---|---|---|---:|---:|---|---:|")
    for row in rows:
        name, year, fy, gid, fye, k, m, s, res, per = row
        per_s = f"{per:,.2f}" if per is not None else ""
        ms = f"{m:,}" if isinstance(m, int) else str(m)
        ss = f"{s:,}" if isinstance(s, int) else str(s)
        print(f"| {name} | {year} | {fy} | {gid} | {fye} | {k} | {ms} | {ss} | {res} | {per_s} |")

if __name__ == "__main__":
    main()
