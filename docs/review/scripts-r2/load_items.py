#!/usr/bin/env python3
"""Round-2 review: build an item cache from the raw Census files (no pipeline code).

Writes /tmp/r2/items.json:
  cities[placeId][surveyYear] = {"gid", "fye", "items": {code: [amount_thousands, flag]}}
  states[stateFips][scope][surveyYear] = {code: amount_thousands}
City governments are found by FIPS state + place (type 2) in each year's directory,
using the place list in data/cities.json. States come from <yy>statetypepu.txt,
level 1 (state and local) and 2 (state government).
"""
import glob, json, os, zipfile, io

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
RAW = os.path.join(ROOT, "data/raw/cities")
OUT = "/tmp/r2/items.json"

# Census's alphabetical state codes used before 2017 (01-51, DC = 09) -> FIPS
ALPHA = ["01","02","04","05","06","08","09","10","11","12","13","15","16","17","18","19","20",
         "21","22","23","24","25","26","27","28","29","30","31","32","33","34","35","36","37",
         "38","39","40","41","42","44","45","46","47","48","49","50","51","53","54","55","56"]
ALPHA2FIPS = {f"{i+1:02d}": f for i, f in enumerate(ALPHA)}

def open_zip(year):
    z = [f for f in glob.glob(os.path.join(RAW, f"{year}*ndividual*nit*.zip"))]
    assert len(z) == 1, (year, z)
    return zipfile.ZipFile(z[0])

def member(zf, pred):
    m = [n for n in zf.namelist() if pred(os.path.basename(n))]
    assert len(m) == 1, m
    return zf.read(m[0]).decode("latin-1")

def main():
    cities = json.load(open(os.path.join(ROOT, "data/cities.json")))["cities"]
    targets = {}
    for c in cities:
        for p in {c["id"], c["qualifying"]["placeId"]}:
            targets[(p[:2], p[2:])] = c["id"]
    extra = {}
    out = {"cities": {}, "states": {}}
    for year in range(2012, 2025):
        zf = open_zip(year)
        dirtxt = member(zf, lambda b: b.startswith(("Fin_GID", "Fin_PID")))
        dattxt = member(zf, lambda b: "FinEstDAT" in b)
        sttxt = member(zf, lambda b: b.endswith("statetypepu.txt"))
        want = {}
        for line in dirtxt.splitlines():
            if year <= 2016:
                gid = line[0:14]; fst = line[113:115]; fpl = line[118:123]; fye = line[147:151]
            else:
                gid = line[0:12]; fst = gid[0:2]; fpl = line[111:116]; fye = line[140:144]
            if len(gid.strip()) != len(gid) or gid[2:3] != "2":
                continue
            pid = targets.get((fst, fpl)) or extra.get((fst, fpl))
            if pid:
                want.setdefault(gid, (pid, fye))
        L = 14 if year <= 2016 else 12
        items = {}
        for line in dattxt.splitlines():
            g = line[:L]
            if g in want:
                code = line[L:L+3]; amt = int(line[L+3:L+15]); flag = line[L+19:L+20]
                items.setdefault(g, {})[code] = [amt, flag]
        for gid, (pid, fye) in want.items():
            rec = out["cities"].setdefault(pid, {})
            if str(year) in rec:
                rec[str(year)]["dupes"] = rec[str(year)].get("dupes", []) + [gid]
                continue
            rec[str(year)] = {"gid": gid, "fye": fye, "items": items.get(gid, {})}
        for line in sttxt.splitlines():
            if len(line) < 20:
                continue
            st = line[0:2]; lvl = line[2]; code = line[4:7]; amt = int(line[8:20])
            fips = ALPHA2FIPS.get(st) if year <= 2016 else st
            if year <= 2016 and st == "00":
                continue
            if lvl not in "12" or fips is None:
                continue
            scope = "state_and_local" if lvl == "1" else "state_government"
            out["states"].setdefault(fips, {}).setdefault(scope, {}).setdefault(str(year), {})[code] = amt
        print(year, "cities found:", len(want))
    json.dump(out, open(OUT, "w"))

if __name__ == "__main__":
    main()
