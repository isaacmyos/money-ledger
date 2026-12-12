"""Print every word pdfplumber reads on the given pages of a PDF, with where it is and whether a
rule strikes it through or underlines it, as JSON {page: {"width": w, "words": [...]}}.

Usage: python3 -I marks.py <file.pdf> <page> [<page> ...]   (pages are 1-based)

Metro Nashville prints its budget ordinance, as the Council adopted it, as a marked-up substitute:
where the Council changed the Mayor's recommended figure, the new figure is underlined and the
Mayor's figure is printed below it, struck through. Neither mark survives in pdftotext's text, so
this reads the rules the PDF draws (lines and hairline rectangles) and tests each word against
them: a rule across the middle of a word (between 30% and 70% of its height) strikes it through;
a rule at or just below its baseline underlines it. A word must lie within the rule's length.
"""
import json
import sys

import pdfplumber

STRIKE_LOW, STRIKE_HIGH = 0.3, 0.7
UNDER_BELOW = 0.5


def rules(page):
    out = []
    for o in list(page.lines) + list(page.rects):
        if abs(o["bottom"] - o["top"]) <= 1.5 and (o["x1"] - o["x0"]) > 3:
            out.append(((o["top"] + o["bottom"]) / 2, o["x0"], o["x1"]))
    return out


def marked_words(page):
    found = rules(page)
    words = []
    for w in page.extract_words(keep_blank_chars=False, use_text_flow=False):
        height = w["bottom"] - w["top"]
        struck = under = False
        for y, x0, x1 in found:
            if x0 > w["x0"] + 1 or x1 < w["x1"] - 1:
                continue
            if w["top"] + STRIKE_LOW * height <= y <= w["top"] + STRIKE_HIGH * height:
                struck = True
            elif w["top"] + STRIKE_HIGH * height < y <= w["bottom"] + UNDER_BELOW * height:
                under = True
        words.append(
            {
                "text": w["text"],
                "x0": round(w["x0"], 2),
                "x1": round(w["x1"], 2),
                "top": round(w["top"], 2),
                "bottom": round(w["bottom"], 2),
                "struck": struck,
                "under": under,
            }
        )
    return words


def main():
    path = sys.argv[1]
    pages = [int(p) for p in sys.argv[2:]]
    out = {}
    with pdfplumber.open(path) as pdf:
        for n in pages:
            page = pdf.pages[n - 1]
            out[str(n)] = {"width": round(page.width, 2), "words": marked_words(page)}
    print(json.dumps(out))


if __name__ == "__main__":
    main()
