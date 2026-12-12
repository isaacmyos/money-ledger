"""Independent recomputation of six city records from Census's 2024 Individual Unit File.
Letter rules only (no pipeline mapping). Usage: python3 -I check_cities.py <repo>"""
import sys, json, zipfile, csv
REPO = sys.argv[1]
# place id -> (PID name, state FIPS, population geography: ("place", code) or ("county", code))
CITIES = {
    "2743000": ("MINNEAPOLIS CITY", "27", ("place", "43000")),
    "3651000": ("NEW YORK CITY", "36", ("place", "51000")),
    "4805000": ("AUSTIN CITY", "48", ("place", "05000")),
    "1714000": ("CHICAGO CITY", "17", ("place", "14000")),
    "0644000": ("LOS ANGELES CITY", "06", ("place", "44000")),
    "1235000": ("JACKSONVILLE CITY", "12", ("county", "031")),
}
z = zipfile.ZipFile(f"{REPO}/data/raw/cities/2024_Individual_Unit_Files.zip")
pid = [n for n in z.namelist() if "Fin_PID" in n][0]
dat = [n for n in z.namelist() if "FinEstDAT" in n][0]
pidl = z.read(pid).decode("latin-1").splitlines()
datl = z.read(dat).decode("latin-1").splitlines()
pops = list(csv.DictReader(open(f"{REPO}/data/raw/cities/sub-est2025.csv", encoding="latin-1")))

def num(c): return int(c[1:]) if c[1:].isdigit() else None
def rev(it): return sum(a for c, a in it.items() if c[0] in "TBCDU" or (c[0] == "A" and num(c) is not None and num(c) < 90))
def exp(it):
    t = 0
    for c, a in it.items():
        n = num(c)
        if n is None: continue
        if c[0] in "EFG" and not 90 <= n <= 94: t += a
        elif c[0] == "I" and n == 89: t += a
        elif c[0] in "JLMQS": t += a
    return t

print("| City | FY (site) | Field | Recomputed ($K) | Site ($K) | Result |\n|---|---|---|---:|---:|---|")
for pidc, (name, st, (geo, code)) in CITIES.items():
    gids = [l[:12] for l in pidl if l[:2] == st and l[2] == "2" and l[12:76].strip() == name]
    assert len(gids) == 1, (name, gids)
    gid = gids[0]
    it = {}
    for l in datl:
        if l[:12] == gid: it[l[12:15]] = it.get(l[12:15], 0) + int(l[15:27])
    pf = json.load(open(f"{REPO}/data/places/{pidc}.json"))
    r = pf["records"][-1]; fy = r["fiscalYear"]
    g = lambda *cs: sum(it.get(c, 0) for c in cs)
    mine = {"revenue.total": rev(it), "spending.total": exp(it), "debt": g("44T", "49U", "64V"),
            "property_tax": g("T01"), "sales_tax": g("T09"), "police": g("E62", "F62", "G62"),
            "k12": g("E12", "F12", "G12")}
    site = {"revenue.total": r["revenue"]["total"], "spending.total": r["spending"]["total"], "debt": r["debtOutstanding"],
            "property_tax": r["revenue"]["bySource"]["property_tax"], "sales_tax": r["revenue"]["bySource"]["sales_tax"],
            "police": r["spending"]["byFunction"]["police"], "k12": r["spending"]["byFunction"]["k12_education"]}
    for k in mine:
        s = site[k]; sv = s["amount"] / 1000 if s["kind"] == "value" else s["kind"]
        ok = "exact" if sv == mine[k] or (mine[k] == 0 and s["kind"] in ("not_applicable",)) else "DIFF"
        print(f"| {pf['place']['name']} | {fy} | {k} | {mine[k]:,} | {sv if isinstance(sv,str) else f'{sv:,.0f}'} | {ok} |")
    if geo == "place":
        row = [p for p in pops if p["SUMLEV"] == "162" and p["STATE"] == st and p["PLACE"] == code][0]
    else:
        row = [p for p in pops if p["SUMLEV"] == "050" and p["STATE"] == st and p["COUNTY"] == code][0]
    mp = int(row[f"POPESTIMATE{fy}"]); sp = pf["place"]["population"].get(str(fy))
    print(f"| {pf['place']['name']} | {fy} | population ({row['NAME']}) | {mp:,} | {sp:,} | {'exact' if mp == sp else 'DIFF'} |")
