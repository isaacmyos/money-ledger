"""Print every number pdfplumber reads on the given pages of a PDF, as JSON {page: [numbers]}.

Usage: python3 -I pdf_numbers.py <file.pdf> <page> [<page> ...]   (pages are 1-based)

This is the second, independent reading of a budget book page: the pipeline takes its figures
from pdftotext -layout and confirms each one appears among the numbers pdfplumber finds on the
same page. Spreadsheet exports often space a number's first digits apart from the rest
("2 23,849,039", "6 ,960,004"), so each line is read twice, as printed and with such gaps closed
where the result is a correctly grouped number, or a lone digit apart from the two that end a line
("Lottery 8 27" reads 827); both readings are reported. "$", "," and "%" are
dropped and "(1,234)" reads as -1234.

Tables printed sideways on a portrait page (North Carolina's agency tables: /Rotate 0, characters
not upright) come out of pdfplumber as one text line per printed line with its characters in
reverse ("549,165,049,21" for 12,940,561,945). Where a page has sideways characters, their lines
are read a second time, reversed, in addition to the page's text as pdfplumber gives it; a page of
upright characters is read exactly as before.
"""
import json
import re
import sys


NUMBER = re.compile(r"\(?\s?-?\$?\s?(?:\d[\d,]*(?:\.\d+)?|\.\d+)\s?\)?")
# A lone 1-2 digit fragment before a comma-grouped number whose first group is short,
# or a digit before a space and a comma: "2 23,849,039" -> "223,849,039", "6 ,960" -> "6,960".
SPLIT_LEAD = re.compile(r"(?<![\d,.])(\d{1,2}) (\d{1,2}(?:,\d{3})+)(?![\d])")
SPLIT_COMMA = re.compile(r"(\d) (,\d{3})")
SPLIT_PAREN = re.compile(r"\( (\d)")
# A lone digit spaced from the two digits that end the line, where the number has no comma group
# to anchor the join: "Public Utility Taxes 7 04" -> "704", "Lottery 8 27" -> "827".
SPLIT_SHORT = re.compile(r"(?<![\d,.])(\d) (\d{2})$")


def closed(line):
    line = SPLIT_PAREN.sub(r"(\1", line)
    line = SPLIT_COMMA.sub(r"\1\2", line)

    def join(match):
        lead, rest = match.group(1), match.group(2)
        if len(lead) + len(rest.split(",")[0]) <= 3:
            return lead + rest
        return match.group(0)

    line = SPLIT_LEAD.sub(join, line)
    return SPLIT_SHORT.sub(r"\1\2", line.rstrip())


def numbers(line):
    found = []
    for match in NUMBER.finditer(line):
        text = match.group(0).strip()
        negative = text.startswith("(") and text.endswith(")") or "-" in text
        digits = re.sub(r"[^\d.]", "", text)
        if digits in ("", ".") or not re.search(r"\d", digits):
            continue
        try:
            value = float(digits)
        except ValueError:
            continue
        found.append(-value if negative else value)
    return found


def page_lines(page):
    """The page's text lines as pdfplumber gives them, plus its sideways lines read the right way round.

    `page` is a pdfplumber page. A sideways character has upright False. The page's own lines are
    always reported, so a page of upright characters is read exactly as before and nothing read
    earlier is lost; where some characters are sideways, the lines of those characters alone are
    added, each reversed (an upright title over a sideways table gives both).
    """
    lines = (page.extract_text() or "").split("\n")
    if any(not c.get("upright", True) for c in page.chars):
        sideways = page.filter(
            lambda o: o.get("object_type") != "char" or not o.get("upright", True)
        )
        lines.extend(line[::-1] for line in (sideways.extract_text() or "").split("\n"))
    return lines


def main():
    import pdfplumber

    path = sys.argv[1]
    pages = [int(p) for p in sys.argv[2:]]
    result = {}
    with pdfplumber.open(path) as pdf:
        for page in pages:
            values = []
            for line in page_lines(pdf.pages[page - 1]):
                values.extend(numbers(line))
                values.extend(numbers(closed(line)))
            result[str(page)] = values
    json.dump(result, sys.stdout)


if __name__ == "__main__":
    main()
