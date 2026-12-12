#!/usr/bin/env python3
"""Round-2 review: check the numbers quoted in docs/data-anomalies.md's checked cases
against raw items (/tmp/r2/items.json from load_items.py). $ thousands unless noted."""
import json

I = json.load(open("/tmp/r2/items.json"))
C, S = I["cities"], I["states"]

def c(pid, sy, code):
    return C[pid][str(sy)]["items"].get(code, [0, ""])[0]

def s(st, scope, y, code):
    return S[st][scope].get(str(y), {}).get(code, 0)

def flags(pid, sy):
    it = C[pid][str(sy)]["items"]
    return sum(1 for a, f in it.values() if f == "I"), len(it)

checks = []
def chk(label, got, claim):
    checks.append((label, got, claim, "ok" if got == claim else "DIFF"))

# Minneapolis T09 surveys 2018-2021 = fiscal 2017-2020
chk("Minneapolis T09 survey 2018-2021", [c("2743000", y, "T09") for y in (2018, 2019, 2020, 2021)], [55666, 62129, 66303, 69418])
chk("Minneapolis T01 survey 2020 (fiscal 2019)", c("2743000", 2020, "T01"), 353456)
chk("Minneapolis T01 survey 2021 (fiscal 2020)", c("2743000", 2021, "T01"), 427798)
chk("Minneapolis 44T end 2020 (survey 2021), $M", round(c("2743000", 2021, "44T") / 1000), 1740)
chk("Minneapolis I89 survey 2022 (fiscal 2021), $M", round(c("2743000", 2022, "I89") / 1000, 1), 19.0)
chk("Minneapolis U20 survey 2022, $M", round(c("2743000", 2022, "U20") / 1000, 1), 8.3)
chk("Minneapolis A50 survey 2021 (fiscal 2020), $M", round(c("2743000", 2021, "A50") / 1000, 1), 97.6)
chk("Minneapolis F50 surveys 2022-2024, $M", [round(c("2743000", y, "F50") / 1000, 1) for y in (2022, 2023, 2024)], [54.4, 48.8, 0.0])
chk("Minneapolis E66 survey 2023, $M", round(c("2743000", 2023, "E66") / 1000, 1), 24.3)
chk("Minneapolis E66 survey 2024", c("2743000", 2024, "E66"), 0)
chk("Minneapolis U20 survey 2024, $M", round(c("2743000", 2024, "U20") / 1000, 1), 1.1)
chk("Minneapolis U11 survey 2023, $M", round(c("2743000", 2023, "U11") / 1000, 1), 37.6)
chk("Minneapolis E62 change survey 2023->2024, $M", round((c("2743000", 2024, "E62") - c("2743000", 2023, "E62")) / 1000, 1), 84.0)
# Chicago fiscal 2021 = survey 2022
chk("Chicago T01 survey 2021->2022, $M", [round(c("1714000", y, "T01") / 1000, 1) for y in (2021, 2022)], [1450.2, 3348.0])
chk("Chicago E23 survey 2021->2022, $M", [round(c("1714000", y, "E23") / 1000, 1) for y in (2021, 2022)], [162.9, 2227.1])
# Anchorage fiscal 2020 = survey 2021
chk("Anchorage U11 survey 2021, $M", round(c("0203000", 2021, "U11") / 1000, 1), 694.6)
chk("Anchorage A92 survey 2021 / 2022 present", [c("0203000", 2021, "A92") > 0, c("0203000", 2022, "A92") > 0], [True, False])
# Salt Lake City survey 2024
chk("Salt Lake City survey 2024 imputed/all", flags("4967000", 2024), (50, 50))
chk("Salt Lake City F01 surveys 2016-2018 (fiscal 2016-2018), $M", [round(c("4967000", y, "F01") / 1000) for y in (2016, 2017, 2018)], [154, 298, 546])
# Huntsville fiscal 2022-2023 = surveys 2023, 2024
chk("Huntsville T09 surveys 2023, 2024", [c("0137000", y, "T09") for y in (2023, 2024)], [303110, 303110])
chk("Huntsville survey 2014 (fiscal 2013) imputed of items", flags("0137000", 2014), (84, 86))
chk("Huntsville M12 survey 2015 (fiscal 2014), $M", round(c("0137000", 2015, "M12") / 1000), 105)
# Memphis E12 surveys 2012-2014
chk("Memphis E12 surveys 2012-2014, $M", [round(c("4748000", y, "E12") / 1000) for y in (2012, 2013, 2014)], ["~1100", "~1100", 0])
# Texas state debt
chk("Texas 49U 2021-2024, $B", [round(s("48", "state_government", y, "49U") / 1e6, 1) for y in (2021, 2022, 2023, 2024)], [38.4, 59.5, 48.0, 64.9])
chk("Texas 29U-39U 2022-2024, $B", [round((s("48", "state_government", y, "29U") - s("48", "state_government", y, "39U")) / 1e6, 1) for y in (2022, 2023, 2024)], [2.0, 3.2, 4.3])
chk("Texas B42 state+local 2019-2021, $B", [round(s("48", "state_and_local", y, "B42") / 1e6, 1) for y in (2019, 2020, 2021)], [2.1, 12.5, 33.3])
# Ohio 44T state+local 2021
chk("Ohio 44T state+local 2021, $B", round(s("39", "state_and_local", 2021, "44T") / 1e6, 1), 32.7)
# CA and NY T41
chk("California T41 state 2021->2022, $B", [round(s("06", "state_government", y, "T41") / 1e6, 2) for y in (2021, 2022)], [26.10, 46.01])
chk("New York T41 state 2021->2022, $B", [round(s("36", "state_government", y, "T41") / 1e6, 2) for y in (2021, 2022)], [4.95, 23.69])
chk("California T40 2020-2021 / 2022-2024, $B", [round(s("06", "state_government", y, "T40") / 1e6, 1) for y in (2020, 2021, 2022, 2023, 2024)], [84.4, 146.3, 146.2, 96.4, 123.1])
chk("California U20 state+local 2022-2024, $B", [round(s("06", "state_and_local", y, "U20") / 1e6, 1) for y in (2022, 2023, 2024)], [2.5, 10.7, 20.7])
chk("California E74 / B79 state+local change 2014->2015, $B", [round((s("06", "state_and_local", 2015, "E74") - s("06", "state_and_local", 2014, "E74")) / 1e6, 1), round((s("06", "state_and_local", 2015, "B79") - s("06", "state_and_local", 2014, "B79")) / 1e6, 1)], [27.4, 20.3])

for row in checks:
    print(" | ".join(str(x) for x in row))
