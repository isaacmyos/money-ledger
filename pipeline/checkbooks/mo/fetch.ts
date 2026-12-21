// Missouri's files: the Missouri Accountability Portal (MAP) publishes one pipe-delimited text file
// of payments per fiscal year on its Data Download page, and a "Payments by Agency" page per year.
//
// The download page serves each file through an ASP.NET form post: its links run
// __doPostBack('EXP_<year>'), which posts the page's own hidden form fields back with that event
// target. `mapPostbackFetch` does exactly that, as a browser would: it reads the page, posts its
// hidden fields with the event target, and streams the file that comes back. No cookies, logins or
// made-up headers; the manifest records each file under the page URL with "#EXP_<year>".
//
// The agency page is a plain GET (`?year=<year>`); its agency totals are summed by MAP's own query,
// so they are the independent total for each year's file.
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { cacheFile, type FetchContext, nodeFetch, type Transport } from "../../lib/fetch/index.ts";
import { requestHeaders } from "../../lib/useragent.ts";
import { MO } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";

/** The manifest URL of a year's file: the download page plus the postback's event target. */
export const fileUrl = (fy: number) => `${MO.downloadPage}#EXP_${fy}`;
export const agencyPageUrl = (fy: number) => `${MO.agencyPage}?year=${fy}`;
export const filePath = (fy: number) => `${MO.rawDir}/fy${fy}/EXP_${fy}.txt`;
export const agencyPagePath = (fy: number) => `${MO.rawDir}/fy${fy}/agencies-${fy}.html`;

function decodeHtml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Hidden form fields (__VIEWSTATE and the like) of an ASP.NET page. */
export function hiddenFields(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of html.matchAll(/<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"/g))
    out[capture(m, 1)] = decodeHtml(capture(m, 2));
  return out;
}

/** A fetch for `cacheFile` that downloads a MAP file through the download page's form post. */
export function mapPostbackFetch(base: Transport = nodeFetch): Transport {
  return async (input) => {
    const url = new URL(input);
    const target = url.hash.slice(1);
    if (!/^EXP_\d{4}$/.test(target)) throw new Error(`Not a MAP download target: ${url.href}`);
    url.hash = "";
    const page = await base(url.href, {
      headers: requestHeaders({ accept: "text/html" }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!page.ok) throw new Error(`HTTP ${page.status} for ${url.href}`);
    const html = await page.text();
    if (!html.includes(`__doPostBack(&#39;${target}&#39;`))
      throw new Error(`${url.href} has no link for ${target}`);
    const form = new URLSearchParams({
      ...hiddenFields(html),
      __EVENTTARGET: target,
      __EVENTARGUMENT: "",
    });
    const response = await base(url.href, {
      method: "POST",
      headers: requestHeaders({
        accept: "text/plain, */*;q=0.5",
        "content-type": "application/x-www-form-urlencoded",
      }),
      body: form.toString(),
      signal: AbortSignal.timeout(900_000),
    });
    const disposition = response.headers.get("content-disposition") ?? "";
    if (response.ok && !disposition.includes(`filename=${target}.txt`))
      throw new Error(`${target}: expected the file ${target}.txt, got "${disposition}"`);
    return response;
  };
}

export async function cacheMoYear(options: FetchContext, fy: number): Promise<void> {
  await cacheFile(
    { ...options, transport: mapPostbackFetch(options.transport) },
    fileUrl(fy),
    filePath(fy),
    `MAP Expenditures ${fy}.txt (EXP_${fy}.txt)`,
  );
  await cacheFile(
    options,
    agencyPageUrl(fy),
    agencyPagePath(fy),
    `MAP Payments by Agency, FY${fy}`,
  );
}

/** One line of a MAP expenditures file. */
export interface MoRow {
  fiscalYear: number;
  agency: string;
  category: string;
  detail: string;
  vendor: string;
  cents: number;
}

export const MO_HEADER = [
  "Fiscal Year",
  "Agency Name",
  "Category Description",
  "Detail Description",
  "Vendor Name",
  "Payments Total",
];

/**
 * Records of a MAP file: each ends with CR LF. A bare LF is part of a field (FY2025 has a vendor
 * name with a line break in it), so it is kept in the record, and read as a space.
 */
export async function* crlfRecords(path: string): AsyncGenerator<string> {
  let rest = "";
  for await (const chunk of createReadStream(path, { encoding: "utf8", highWaterMark: 1 << 20 })) {
    const parts = (rest + (chunk as string)).split("\r\n");
    rest = must(parts.pop(), "parts.pop(…)");
    for (const p of parts) yield p;
  }
  if (rest !== "") yield rest;
}

/**
 * Stream the rows of a cached year file. Fields are separated by "|" and never quoted; a line with
 * more than six fields (a "|" inside a vendor name) keeps the extra fields in the vendor name.
 */
export async function* moRows(repoRoot: string, fy: number): AsyncGenerator<MoRow> {
  let header = true;
  for await (const raw of crlfRecords(join(repoRoot, filePath(fy)))) {
    const line = raw.replace(/^\uFEFF/, "").replace(/[\t\n]+/g, " ");
    if (header) {
      const fields = line.split("|").map((f) => f.trim());
      if (fields.join("|") !== MO_HEADER.join("|"))
        throw new Error(`FY${fy}: unexpected header ${line}`);
      header = false;
      continue;
    }
    if (line.trim() === "") continue;
    const f = line.split("|");
    if (f.length < 6) throw new Error(`FY${fy}: short line ${line}`);
    const vendor = f.slice(4, f.length - 1).join("|");
    yield {
      fiscalYear: Number.parseInt(firstOf(f), 10),
      agency: itemAt(f, 1).trim(),
      category: itemAt(f, 2).trim(),
      detail: itemAt(f, 3).trim(),
      vendor: vendor.trim(),
      cents: parseCents(lastOf(f).trim()),
    };
  }
}

/** The agency totals on a cached "Payments by Agency" page, and its "as of" date. */
export function parseAgencyPage(
  html: string,
  fy: number,
): { asOf: string; agencies: { name: string; cents: number }[] } {
  const heading = new RegExp(
    `Agency Payments for Fiscal Year ${fy}(?:</strong>)? \\(as of ([A-Za-z]+ \\d+, \\d{4})\\)`,
  );
  const m = heading.exec(html);
  if (!m) throw new Error(`FY${fy}: the agency page is not for fiscal year ${fy}`);
  const agencies: { name: string; cents: number }[] = [];
  const gridRows = /<tr class="colorGrid(?:Alternate)?Row"[^>]*>([\s\S]*?)<\/tr>/g;
  for (const row of html.matchAll(gridRows)) {
    const cells = [...capture(row, 1).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) =>
      decodeHtml(capture(c, 1).replace(/<[^>]+>/g, ""))
        .replace(/\s+/g, " ")
        .trim(),
    );
    if (cells.length !== 3 || !/^\$-?[\d,]+\.\d\d$/.test(itemAt(cells, 2))) continue;
    agencies.push({
      name: itemAt(cells, 1),
      cents: parseCents(itemAt(cells, 2).replace(/[$,]/g, "")),
    });
  }
  if (agencies.length === 0) throw new Error(`FY${fy}: no agency rows on the agency page`);
  return { asOf: capture(m, 1), agencies };
}
