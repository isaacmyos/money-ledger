"""Print the words pdfplumber reads on the given pages of a PDF, with their positions, as JSON.

Usage: python3 -I words.py <file.pdf> <page> [<page> ...]   (pages are 1-based)

Output: {"<page>": [[x0, x1, top, bottom, text], ...]}, coordinates in points from the top left,
zero-width characters (U+200B and the like) removed from each word and words left empty dropped.
Used by books.ts to read the City of Boston's department tables, whose labels pdftotext splits
(see books.ts). The figures read this way are checked against the pdftotext reading of the page.
"""
import json
import re
import sys

import pdfplumber

ZERO_WIDTH = re.compile("[\u200b\u200c\u200d\ufeff]")


def main():
    path = sys.argv[1]
    pages = [int(p) for p in sys.argv[2:]]
    out = {}
    with pdfplumber.open(path) as pdf:
        for number in pages:
            page = pdf.pages[number - 1]
            words = []
            for w in page.extract_words(keep_blank_chars=False, use_text_flow=False):
                text = ZERO_WIDTH.sub("", w["text"])
                if text:
                    words.append(
                        [round(w["x0"], 2), round(w["x1"], 2), round(w["top"], 2), round(w["bottom"], 2), text]
                    )
            out[str(number)] = words
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
