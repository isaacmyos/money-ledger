"""Print the cells of a workbook's first sheet as JSON: a list of rows, each a list of cell values.

Usage: python3 -I sheet_cells.py <file.xlsx|file.xls>

The Illinois Governor's Office of Management and Budget publishes its enacted Table I-A as an
Excel workbook (.xlsx in some years, the older binary .xls in others). This reads the values the
workbook stores (openpyxl with data_only for .xlsx, xlrd for .xls), never formulas, macros or
external links, and prints them unchanged: numbers as numbers, text as text, empty cells as "".
Run isolated (-I) so nothing next to the downloaded file can be imported.
"""
import json
import sys


def xlsx_rows(path):
    import openpyxl

    book = openpyxl.load_workbook(path, data_only=True, read_only=True)
    sheet = book.worksheets[0]
    rows = [["" if c is None else c for c in row] for row in sheet.iter_rows(values_only=True)]
    book.close()
    return sheet.title, rows


def xls_rows(path):
    import xlrd

    book = xlrd.open_workbook(path, on_demand=True)
    sheet = book.sheet_by_index(0)
    rows = [sheet.row_values(i) for i in range(sheet.nrows)]
    return sheet.name, rows


def main():
    path = sys.argv[1]
    title, rows = xlsx_rows(path) if path.lower().endswith(".xlsx") else xls_rows(path)
    for row in rows:
        for i, cell in enumerate(row):
            if isinstance(cell, float) and cell.is_integer() and abs(cell) < 2**53:
                row[i] = int(cell)
            elif not isinstance(cell, (int, float, str)):
                row[i] = str(cell)
    json.dump({"sheet": title, "rows": rows}, sys.stdout)


if __name__ == "__main__":
    main()
