"""Independent recomputation of state figures from raw Census files.
Does not import or reuse any pipeline code. Run with: python3 -I check_states.py <repo>
Reads: data/raw/census/<year>/*Unit*.zip (statetypepu item file), 2019 Table 1 xlsx,
GS00LOCALFIN.zip (2024 published lines), popest CSVs; compares with data/places/<fips>.json."""
import sys, json, zipfile, io, csv, re
import openpyxl
REPO = sys.argv[1]
STATES = {"27":"Minnesota","06":"California","48":"Texas","36":"New York","55":"Wisconsin",
          "26":"Michigan","28":"Mississippi","12":"Florida","11":"District of Columbia","56":"Wyoming"}
YEARS = [2019, 2024]

def item_file(year):
    import glob
    z = zipfile.ZipFile(glob.glob(f"{REPO}/data/raw/census/{year}/*nit*.zip")[0])
    name = [n for n in z.namelist() if n.endswith("statetypepu.txt")][0]
    out = {}
    for line in z.read(name).decode("latin-1").splitlines():
        if len(line) < 20: continue
        st, lvl, code, amt = line[0:2], line[2], line[4:7], int(line[8:20])
        out.setdefault((st, lvl), {})[code] = out.get((st, lvl), {}).get(code, 0) + amt
    return out

def gen_rev(items):
    t = 0
    for c, a in items.items():
        L = c[0]
        if L in "TBCDU": t += a
        elif L == "A" and not c[1:].isdigit(): pass
        elif L == "A" and int(c[1:]) < 90: t += a
    return t

def gen_exp(items):
    t = 0
    for c, a in items.items():
        L, n = c[0], c[1:]
        if not n.isdigit(): continue
        n = int(n)
        if L in "EFG" and not (90 <= n <= 94): t += a
        elif L == "I" and n == 89: t += a
        elif L in "JLMQS": t += a
    return t

def debt(items):
    return items.get("44T", 0) + items.get("49U", 0) + items.get("64V", 0)

def cats(items):
    g = lambda *cs: sum(items.get(c, 0) for c in cs)
    return {
        "property_tax": g("T01"),
        "individual_income_tax": g("T40"),
        "federal_aid": sum(a for c, a in items.items() if c[0] == "B"),
        "k12_education": g("E12","F12","G12","M12","Q12"),
        "police": g("E62","F62","G62","M62"),
    }

def gs00_2024():
    z = zipfile.ZipFile(f"{REPO}/data/raw/census/gs00/GS00LOCALFIN.zip")
    out = {}
    for row in z.read("GS00LOCALFIN.dat").decode("latin-1").splitlines():
        p = row.split("|")
        if p[0] != "2024" or p[1] != "02": continue
        if p[6] in ("LF0002","LF0092","LF0103","LF0231","LF0009","LF0018","LF0004"):
            out[(p[2], p[8], p[6])] = int(p[10])
    return out

def table1_2019():
    wb = openpyxl.load_workbook(f"{REPO}/data/raw/census/2019/19slsstab1.xlsx", read_only=True, data_only=True)
    rows = list(wb.worksheets[0].iter_rows(values_only=True))
    header = rows[10]
    col = {str(c).strip(): j for j, c in enumerate(header) if c}
    byline = {r[0]: r for r in rows if isinstance(r[0], int)}
    out = {}
    for st, name in STATES.items():
        j = col[name]
        for line in (2, 4, 9, 18, 55, 66, 125, 73, 92):
            r = byline[line]
            out[(st, "001", line)] = r[j]
            out[(st, "002", line)] = r[j + 2]
    return out

def pop(year, st):
    if year >= 2020:
        with open(f"{REPO}/data/raw/census/popest/NST-EST2025-ALLDATA.csv", encoding="latin-1") as f:
            for r in csv.DictReader(f):
                if r["SUMLEV"] == "040" and r["STATE"] == st: return int(r[f"POPESTIMATE{year}"])
    else:
        tot = 0
        with open(f"{REPO}/data/raw/census/popest/sc-est2020int-alldata6.csv", encoding="latin-1") as f:
            for r in csv.DictReader(f):
                if r["STATE"] == st and r["SEX"] == "0" and r["ORIGIN"] == "0":
                    tot += int(r[f"POPESTIMATE{year}"])
        return tot

def main():
    gs = gs00_2024(); t19 = table1_2019()
    rows = []; bad = 0
    for year in YEARS:
        itf = item_file(year)
        for st, name in STATES.items():
            pf = json.load(open(f"{REPO}/data/places/{st}.json"))
            for lvl, scope in (("1","state_and_local"),("2","state_government")):
                rec = [r for r in pf["records"] if r["fiscalYear"] == year and r["scope"] == scope][0]
                items = itf.get((st, lvl), {})
                ours = {"rev": gen_rev(items), "exp": gen_exp(items), "debt": debt(items), **cats(items)}
                gt = "001" if lvl == "1" else "002"
                if year == 2024:
                    pub = {"rev": gs.get((st, gt, "LF0002")), "exp": (gs.get((st, gt, "LF0092")) or 0) + (gs.get((st, gt, "LF0103")) or 0),
                           "debt": gs.get((st, gt, "LF0231")), "property_tax": gs.get((st, gt, "LF0009"))}
                else:
                    pub = {"rev": t19[(st, gt, 2)], "exp": (t19[(st, gt, 55)] or 0) + (t19[(st, gt, 66)] or 0),
                           "debt": t19[(st, gt, 125)], "property_tax": t19[(st, gt, 9)],
                           "individual_income_tax": t19[(st, gt, 18)], "federal_aid": t19[(st, gt, 4)],
                           "police": t19[(st, gt, 92)]}
                site = {"rev": rec["revenue"]["total"], "exp": rec["spending"]["total"], "debt": rec["debtOutstanding"],
                        "property_tax": rec["revenue"]["bySource"]["property_tax"],
                        "individual_income_tax": rec["revenue"]["bySource"]["individual_income_tax"],
                        "federal_aid": rec["revenue"]["bySource"]["federal_aid"],
                        "k12_education": rec["spending"]["byFunction"]["k12_education"],
                        "police": rec["spending"]["byFunction"]["police"]}
                for k, sv in site.items():
                    s = sv["amount"] / 1000 if sv["kind"] == "value" else sv["kind"]
                    p = pub.get(k)
                    i = ours.get(k)
                    if st == "11" and scope == "state_government":
                        status = "ok-na" if sv["kind"] == "not_applicable" else "CHECK"
                    else:
                        ref = p if p is not None else i
                        status = "exact" if s == ref else (f"diff {s - ref:+,.0f}" if isinstance(s, (int, float)) and ref is not None else "CHECK")
                        if isinstance(s, (int, float)) and ref is not None and abs(s - ref) > 3: bad += 1
                    rows.append((name, scope, year, k, p, i, s, status))
                popn = pf["place"]["population"].get(str(year))
                mine = pop(year, st)
                rows.append((name, scope, year, "population", mine, None, popn, "exact" if mine == popn else "DIFF"))
    print("| State | Scope | FY | Field | Published ($K) | Item-sum ($K) | Site ($K) | Result |")
    print("|---|---|---|---|---:|---:|---:|---|")
    for r in rows:
        f = lambda v: f"{v:,.0f}" if isinstance(v, (int, float)) else ("" if v is None else str(v))
        print(f"| {r[0]} | {r[1]} | {r[2]} | {r[3]} | {f(r[4])} | {f(r[5])} | {f(r[6])} | {r[7]} |")
    print(f"\nlarge mismatches: {bad}", file=sys.stderr)
main()
