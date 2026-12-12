#!/usr/bin/env python3
"""Round-2 review: draw 30 random findings and compare the site's summary ("From the
auditor's description") and excerpt with the auditor's text in data/raw/findings.

For each finding it reports:
- excerpt check: the excerpt (minus a trailing ellipsis) is a prefix of the whitespace-collapsed text;
- summary check: share of the summary's words (lowercased, alphanumeric) that occur in the
  text, and the longest run of summary words found verbatim in order;
- the condition paragraph, for reading by hand.
Usage: python3 findings_text_sample.py [n] [seed]
"""
import glob, json, os, random, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))

def norm_ws(s):
    return re.sub(r"\s+", " ", s).strip()

def words(s):
    return re.findall(r"[a-z0-9$][a-z0-9$.,%'-]*", s.lower())

def clean(w):
    return w.strip(".,;:'\"()")

def main():
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 4242
    text = {}
    for r in json.load(open(os.path.join(ROOT, "data/raw/findings/findings-text-p1.json"))):
        text.setdefault((r["report_id"], r["finding_ref_number"]), []).append(r["finding_text"])
    pool = []
    for p in sorted(glob.glob(os.path.join(ROOT, "data/findings/*.json"))):
        if p.endswith("summary.json"):
            continue
        d = json.load(open(p))
        for a in d.get("audits", []):
            for f in a["findings"]:
                pool.append((d["name"], a["reportId"], f))
    random.Random(seed).shuffle(pool)
    for name, rid, f in pool[:n]:
        t = text.get((rid, f["referenceNumber"]))
        print("=" * 100)
        print(f"{name} | {rid} | {f['referenceNumber']} | {f['program']} | summaryBy={f['summaryBy']}")
        if not t:
            print("  NO TEXT ROW")
            continue
        full = norm_ws(" ".join(t))
        ex = f["excerpt"].rstrip("…")
        print(f"  excerpt prefix of text: {full.startswith(ex)}  (len {len(f['excerpt'])}; text rows {len(t)})")
        s = f.get("summary") or ""
        sw = [clean(w) for w in words(s)]
        tw = set(clean(w) for w in words(full))
        found = sum(1 for w in sw if w in tw)
        # longest in-order run
        tl = [clean(w) for w in words(full)]
        tjoined = " " + " ".join(tl) + " "
        best = 0
        for i in range(len(sw)):
            for j in range(len(sw), i + best, -1):
                if " " + " ".join(sw[i:j]) + " " in tjoined:
                    best = max(best, j - i)
                    break
        print(f"  summary words in text: {found}/{len(sw)}; longest verbatim run: {best} words")
        print(f"  SUMMARY: {s}")
        m = re.search(r"(condition[^:]{0,40}:|what problem did the audit work identify\??)", full, re.I)
        start = m.start() if m else 0
        print(f"  TEXT@condition: {full[start:start + 900]}")

if __name__ == "__main__":
    main()
