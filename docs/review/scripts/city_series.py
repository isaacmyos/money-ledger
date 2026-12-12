"""Pull one government's items across Census survey years, straight from the unit files.
Usage: python3 -I city_series.py <repo> <NAME IN PID> <STATE 2-digit census code> <item,item,...>"""
import sys, zipfile, glob
repo, name, st, items = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4].split(",")
for y in range(2017, 2025):
    zs = glob.glob(f"{repo}/data/raw/census/{y}/*nit*.zip") or glob.glob(f"{repo}/data/raw/cities/{y}_*.zip")
    z = zipfile.ZipFile(zs[0])
    pid = [n for n in z.namelist() if "Fin_PID" in n][0]
    dat = [n for n in z.namelist() if "FinEstDAT" in n][0]
    ids = [l[:12] for l in z.read(pid).decode("latin-1").splitlines() if l[12:76].strip() == name and l[:2] in st.split("|")]
    if not ids: print(y, "not found"); continue
    gid = ids[0]
    tot = {}
    for l in z.read(dat).decode("latin-1").splitlines():
        if l.startswith(gid):
            tot[l[12:15]] = tot.get(l[12:15], 0) + int(l[15:27])
    print(y, gid, {i: tot.get(i, 0) for i in items}, "sum:", sum(tot.get(i, 0) for i in items))
