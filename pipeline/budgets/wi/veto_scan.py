"""Every amount the Governor's partial vetoes mark in a Wisconsin budget act's schedule.

The Legislative Reference Bureau's published act prints vetoed text in red and the amount the
Governor wrote in boxed, in white on black. This prints, as JSON, every amount (a figure with
thousands separators, a figure of one to three digits, or "-0-") on the given pages whose fill
colour is red (struck) or white (written in), with its page, so a test can confirm that the vetoes
the place file declares are all of them. Run isolated: python3 -I veto_scan.py <act.pdf> <first> <last>
"""

import json
import re
import sys

AMOUNT = re.compile(r"^(\d{1,3}(,\d{3})*|[−-]0[−-])$")


def colour(value):
    if value is None:
        return None
    vals = tuple(float(v) for v in (value if isinstance(value, (list, tuple)) else (value,)))
    if vals == (1.0, 0.0, 0.0):
        return "struck"
    if vals == (1.0,) or vals == (1.0, 1.0, 1.0):
        return "written"
    return None


def main():
    import pdfplumber

    path, first, last = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    out = []
    with pdfplumber.open(path) as pdf:
        for number in range(first, last + 1):
            page = pdf.pages[number - 1]
            for word in page.extract_words(extra_attrs=["non_stroking_color"]):
                kind = colour(word.get("non_stroking_color"))
                if kind and AMOUNT.match(word["text"]):
                    out.append({"page": number, "kind": kind, "figure": word["text"]})
    print(json.dumps(out))


if __name__ == "__main__":
    main()
