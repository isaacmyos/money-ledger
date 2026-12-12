"""Print every sheet of a workbook as JSON: {"sheets": [{"name": ..., "cells": [[ref, value], ...]}]}.

Usage: python3 -I sheet_cells.py <file.xlsx>

The Colorado Office of State Planning and Budgeting publishes the Governor's November 1 budget
tables as a Google Sheet, which the place file downloads as .xlsx. This reads the values the
workbook stores (openpyxl with data_only), never formulas, macros or external links, and prints
each non-empty cell with its A1 reference: numbers as numbers, text as text. Run isolated (-I) so
nothing next to the downloaded file can be imported.
"""
import json
import sys


def main():
    import openpyxl

    book = openpyxl.load_workbook(sys.argv[1], data_only=True)
    sheets = []
    for sheet in book.worksheets:
        cells = []
        for row in sheet.iter_rows():
            for cell in row:
                value = cell.value
                if value is None or value == "":
                    continue
                if isinstance(value, bool) or not isinstance(value, (int, float, str)):
                    value = str(value)
                cells.append([cell.coordinate, value])
        sheets.append({"name": sheet.title, "cells": cells})
    book.close()
    json.dump({"sheets": sheets}, sys.stdout)


if __name__ == "__main__":
    main()
