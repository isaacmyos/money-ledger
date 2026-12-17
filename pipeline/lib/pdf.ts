// Text of PDF documents from poppler's pdftotext in -layout mode, which keeps table columns lined
// up, and a second reading of the same pages with pdfplumber when it is installed, so every figure
// a budget reader takes from a page is confirmed by two independent extractors. Downloads are
// untrusted bytes: the tools only read them.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../shared/read-json.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

/** A PDF's whole text, columns kept in place. */
export function pdfLayoutText(path: string): string {
  return execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

export function pdfPageCount(path: string): number {
  const info = execFileSync("pdfinfo", [path], { encoding: "utf8" });
  const match = /^Pages:\s+(\d+)/m.exec(info);
  if (!match) throw new Error(`pdfinfo gave no page count for ${path}`);
  return Number(match[1]);
}

/** One page's text (1-based page index), columns kept in place. */
export function pdfPageText(path: string, page: number): string {
  return execFileSync("pdftotext", ["-layout", "-f", String(page), "-l", String(page), path, "-"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Whether python3 can import pdfplumber (pip install --break-system-packages pdfplumber). */
export function hasPdfplumber(): boolean {
  try {
    execFileSync("python3", ["-I", "-c", "import pdfplumber"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Every number pdfplumber reads on the given pages, by page. Run isolated (-I) so nothing next to
 * the downloaded file can be imported.
 */
export function pdfplumberNumbers(path: string, pages: number[]): Map<number, number[]> {
  const out = execFileSync(
    "python3",
    ["-I", join(HERE, "pdf_numbers.py"), path, ...pages.map(String)],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const parsed = parseJson(out, z.record(z.string(), z.array(z.number())), `numbers of ${path}`);
  return new Map(Object.entries(parsed).map(([page, values]) => [Number(page), values]));
}
