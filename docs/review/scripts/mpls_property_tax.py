"""Minneapolis: Census unit-file items by survey year against the City's ACFR (Schedule 2,
governmental activities, $ thousands, from the FY2025 ACFR statistical section; Schedule 8 levy).
ACFR values typed from /home/claude/minneapolis-money-ledger/source/research/tables/acfr2025_statistical_schedules_1-5.txt
and _8-12.txt (City of Minneapolis 2025 ACFR, statistical section).
Usage: python3 -I mpls_property_tax.py <repo>"""
import sys, zipfile, glob
REPO = sys.argv[1]
GID = "272053193551"  # MINNEAPOLIS CITY, Hennepin, in every Fin_PID file 2017-2024
ACFR = {  # calendar year: (general property tax and fiscal disparities, tax increment, franchise gov+bta, local taxes)
    2016: (247708, 49616, 29515, 80851), 2017: (278088, 55666, 32143, 83266),
    2018: (271192, 62129, 34772, 89794), 2019: (287049, 66303, 32370, 89182),
    2020: (308146, 69418, 31181, 49290), 2021: (329021, 27435, 33635, 33133),
    2022: (369767, 1108, 40758 + 339, 66666), 2023: (383051, 491, 40122 + 356, 77608)}
LEVY = {2016: 297580, 2017: 313941, 2018: 331208, 2019: 349971, 2020: 374309, 2021: 395827, 2022: 417419, 2023: 444387}
print("| Survey year | ACFR year (Y-1) | T15 franchise | ACFR franchise | T09+T10+T19 | ACFR local taxes | T09 alone | ACFR tax increment | T01 | ACFR property + TIF | T01 gap | gap % | ACFR levy (Y-1) |")
print("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
for y in range(2017, 2025):
    zs = glob.glob(f"{REPO}/data/raw/census/{y}/*nit*.zip")
    z = zipfile.ZipFile(zs[0])
    dat = [n for n in z.namelist() if "FinEstDAT" in n][0]
    it = {}
    for l in z.read(dat).decode("latin-1").splitlines():
        if l.startswith(GID): it[l[12:15]] = it.get(l[12:15], 0) + int(l[15:27])
    a = ACFR[y - 1]; g = lambda c: it.get(c, 0)
    loc = g("T09") + g("T10") + g("T19"); prop = a[0] + a[1]
    print(f"| {y} | {y-1} | {g('T15'):,} | {a[2]:,} | {loc:,} | {a[3]:,} | {g('T09'):,} | {a[1]:,} | {g('T01'):,} | {prop:,} | {g('T01') - prop:+,} | {100 * (g('T01') - prop) / prop:+.1f}% | {LEVY[y-1]:,} |")
