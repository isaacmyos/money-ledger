// One reader per state with an index (offices.ts): each reads its auditor's own list and returns
// the reports as that list gives them. Pure parsing here; run.ts does the fetching through a
// `get` that caches every response under data/raw/auditor-reports/.
import { z } from "zod";
import type { AuditorReport } from "../../schema/auditor-reports.ts";
import { parseJson } from "../../shared/read-json.ts";
import type { ReaderId } from "./offices.ts";
import { MONTHS, monthName } from "../../shared/months.ts";
import { capture, firstOf } from "../../shared/must.ts";

export type Get = (url: string, file: string) => Promise<string>;

export interface ReaderResult {
  listUrl: string;
  covers: string;
  reports: AuditorReport[];
}

/** HTML entities and tags out, spaces collapsed. */
export function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

const LOWER = MONTHS.map((m) => m.toLowerCase());

/** "November 2026" or "NOV 2026" to "2026-11"; null when it isn't one. */
export function monthYear(s: string): string | null {
  const m = /^([A-Za-z]{3,9})\.? (\d{4})$/.exec(s.trim());
  if (m === null) return null;
  const i = LOWER.findIndex(
    (x) => x.startsWith(capture(m, 1).toLowerCase()) && capture(m, 1).length >= 3,
  );
  return i < 0 ? null : `${m[2]}-${String(i + 1).padStart(2, "0")}`;
}

/** "2024-01-09" or "2024-01" to "January 2024". */
export function monthWords(date: string): string {
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (m === null) return date;
  return `${monthName(Number(capture(m, 2)))} ${capture(m, 1)}`;
}

const newestFirst = (a: AuditorReport, b: AuditorReport): number =>
  b.date.localeCompare(a.date) || a.title.localeCompare(b.title);

/** Reports from this year on are kept: a light index of recent work, not an archive. */
export const SINCE = 2022;

// ---------- California State Auditor: its WordPress REST API ----------

const wpPost = z.looseObject({
  date: z.string(),
  link: z.string(),
  title: z.object({ rendered: z.string() }),
  csa_audit_type: z.array(z.number()).optional(),
  csa_report_agency: z.array(z.number()).optional(),
});
const wpTerm = z.looseObject({ id: z.number(), name: z.string() });

async function wpAll<S extends z.ZodType>(
  get: Get,
  base: string,
  file: string,
  row: S,
): Promise<z.output<S>[]> {
  const out: z.output<S>[] = [];
  for (let page = 1; page < 50; page++) {
    const body = await get(
      `${base}${base.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      `${file}-p${page}.json`,
    );
    const rows = parseJson(body, z.array(row), `${file} page ${page}`);
    out.push(...rows);
    if (rows.length < 100) return out;
  }
  throw new Error(`${file}: more than 49 pages`);
}

async function california(get: Get): Promise<ReaderResult> {
  const api = "https://www.auditor.ca.gov/wp-json/wp/v2";
  const types = await wpAll(get, `${api}/csa_audit_type?_fields=id,name`, "ca/audit-types", wpTerm);
  const agencies = await wpAll(
    get,
    `${api}/csa_report_agency?_fields=id,name`,
    "ca/agencies",
    wpTerm,
  );
  const posts = await wpAll(
    get,
    `${api}/posts?_fields=date,link,title,csa_audit_type,csa_report_agency&after=${SINCE}-01-01T00:00:00`,
    "ca/posts",
    wpPost,
  );
  const report = types.find((t) => t.name === "Report")?.id;
  if (report === undefined) throw new Error("California: no audit type named Report");
  const agencyName = new Map(agencies.map((a) => [a.id, text(a.name)]));
  const reports = posts
    // "Recommendation" posts are the agencies' responses to a report, filed under its number.
    .filter((p) => (p.csa_audit_type ?? []).includes(report))
    .map((p) => ({
      title: text(p.title.rendered),
      date: p.date.slice(0, 10),
      agencies: (p.csa_report_agency ?? []).flatMap((id) => agencyName.get(id) ?? []).slice(0, 12),
      kind: null,
      url: p.link,
    }));
  reports.sort(newestFirst);
  return {
    listUrl: "https://www.auditor.ca.gov/reports/",
    covers: `Every report on the State Auditor's report list from ${monthWords(reports.at(-1)?.date ?? "")} on, with the agencies it names; the agencies' responses, filed under the same report number, are left out.`,
    reports,
  };
}

// ---------- Office of the District of Columbia Auditor: its WordPress REST API ----------

async function districtOfColumbia(get: Get): Promise<ReaderResult> {
  const posts = await wpAll(
    get,
    `https://dcauditor.org/wp-json/wp/v2/report?_fields=date,link,title&after=${SINCE}-01-01T00:00:00`,
    "dc/reports",
    wpPost,
  );
  return {
    listUrl: "https://dcauditor.org/reports/",
    covers: `Every report the D.C. Auditor has posted since ${SINCE}. The list names topics, not one audited agency, so no agency is given.`,
    reports: posts
      .map((p) => ({
        title: text(p.title.rendered),
        date: p.date.slice(0, 10),
        agencies: [],
        kind: null,
        url: p.link,
      }))
      .sort(newestFirst),
  };
}

// ---------- Minnesota Office of the Legislative Auditor: three plain HTML lists ----------

const MN = "https://www.auditor.leg.state.mn.us";

/** The page's own content, between the Legislature's header and footer, without comments. */
function mnMain(html: string): string {
  const start = html.indexOf('id="legContainerMain"');
  const end = html.indexOf('id="legFooter"');
  if (start < 0 || end < start) throw new Error("Minnesota: page layout changed");
  return html.slice(start, end).replace(/<!--[\s\S]*?-->/g, "");
}

/** "Department of Human Services: Behavioral Health ..., January 2026" -> its parts. */
export function mnFadItem(
  raw: string,
): { agency: string | null; title: string; date: string } | null {
  const t = text(raw);
  const m = /^(.*), ([A-Z][a-z]+ \d{4})$/.exec(t);
  const date = m === null ? null : monthYear(capture(m, 2));
  if (m === null || date === null) return null;
  const colon = capture(m, 1).indexOf(": ");
  return { agency: colon > 0 ? capture(m, 1).slice(0, colon) : null, title: capture(m, 1), date };
}

/** The colon form "Agency: Topic" names the agency; other titles don't. */
const agencyOf = (title: string): string[] => {
  const colon = title.indexOf(": ");
  return colon > 0 ? [title.slice(0, colon)] : [];
};

async function minnesota(get: Get): Promise<ReaderResult> {
  const reports: AuditorReport[] = [];
  // Financial audits: one page a year, listed on the chronological page (fdrt2026.htm, fdrt25.htm).
  const chrono = mnMain(await get(`${MN}/fad/fadchrono.htm`, "mn/fadchrono.htm"));
  const yearPages = [...chrono.matchAll(/<a href="(fdrt[\w]+\.htm)">(\d{4})<\/a>/g)]
    .filter((m) => Number(m[2]) >= SINCE)
    .map((m) => capture(m, 1));
  if (yearPages.length === 0) throw new Error("Minnesota: no yearly financial audit pages listed");
  for (const page of yearPages) {
    const html = mnMain(await get(`${MN}/fad/${page}`, `mn/${page}`));
    for (const block of html.split(/<p>/i)) {
      // A block opens with its kind ("Performance Audits"); in the financial statements part, a
      // block opens with the body whose statements follow ("Public Employees Retirement ...").
      const heading = text(/<b>([\s\S]*?)<\/b>/i.exec(block)?.[1] ?? "");
      const isKind = /audit|examination|statement|review|evaluation/i.test(heading);
      for (const a of block.matchAll(/<a\s+href="([^"]+)"\s*>([\s\S]*?)<\/a\s*>/gi)) {
        const item = mnFadItem(capture(a, 2));
        if (item === null) continue;
        const agency = item.agency ?? (isKind || heading === "" ? null : heading);
        reports.push({
          title: item.agency === null && agency !== null ? `${agency}: ${item.title}` : item.title,
          date: item.date,
          agencies: agency === null ? [] : [agency],
          kind: isKind ? heading.replace(/s$/, "") : "Financial Statement",
          url: new URL(capture(a, 1), `${MN}/fad/`).href,
        });
      }
    }
  }
  // Program evaluations: one chronological page.
  const ped = mnMain(await get(`${MN}/ped/stud-chr.htm`, "mn/stud-chr.htm"));
  for (const a of ped.matchAll(
    /<a\s+href="([^"]+)"\s+class="[^"]*list-group-item[^"]*"\s*>([^<]*)<small[^>]*>([^<]+)<\/small>\s*<\/a>/gi,
  )) {
    const date = monthYear(text(capture(a, 3)));
    if (date === null || Number(date.slice(0, 4)) < SINCE) continue;
    const title = text(capture(a, 2));
    reports.push({
      title,
      date,
      agencies: agencyOf(title),
      kind: "Program evaluation",
      url: new URL(capture(a, 1), `${MN}/ped/`).href,
    });
  }
  // Special reviews: one chronological page; the list gives the year only.
  const sr = mnMain(await get(`${MN}/sreview/creviews.htm`, "mn/creviews.htm"));
  for (const li of sr.matchAll(
    /<li>\s*([\s\S]*?):\s*<a\s+href="([^"]+)"[^>]*>\s*(\d{4})\s*<\/a>\s*<\/li>/gi,
  )) {
    const year = Number(li[3]);
    if (year < SINCE) continue;
    const title = text(capture(li, 1));
    reports.push({
      title,
      date: String(year),
      agencies: [],
      kind: "Special review",
      url: new URL(capture(li, 2), `${MN}/sreview/`).href,
    });
  }
  return {
    listUrl: `${MN}/allreports.htm`,
    covers: `The Legislative Auditor's financial audits, program evaluations and special reviews since ${SINCE}, from its three report lists. An agency is given where the title names it ("Department of Human Services: ...").`,
    reports: reports.sort(newestFirst),
  };
}

// ---------- Texas State Auditor's Office: the home page's list of recent reports ----------

async function texas(get: Get): Promise<ReaderResult> {
  const html = await get("https://sao.texas.gov/", "tx/home.html");
  const start = html.indexOf('id="recentReports"');
  const end = html.indexOf('id="annualReports"');
  if (start < 0 || end < start) throw new Error("Texas: the recent reports list moved");
  const reports: AuditorReport[] = [];
  for (const li of html.slice(start, end).matchAll(/<li>([\s\S]*?)<\/li>/gi)) {
    const parts = [...capture(li, 1).matchAll(/<div class="background-text">([\s\S]*?)<\/div>/gi)];
    const title = text(parts[0]?.[1] ?? "");
    const date = monthYear(firstOf(text(parts[1]?.[1] ?? "").split("|")).trim());
    const pdf = /href="(\/Reports\/Main\/[^"]+\.pdf)"/i.exec(capture(li, 1))?.[1];
    if (title === "" || date === null || pdf === undefined)
      throw new Error(
        `Texas: a recent report the reader can't read: ${text(capture(li, 1)).slice(0, 80)}`,
      );
    reports.push({
      title,
      date,
      agencies: [],
      kind: null,
      url: new URL(pdf, "https://sao.texas.gov").href,
    });
  }
  return {
    listUrl: "https://sao.texas.gov/",
    covers:
      "The latest reports on the State Auditor's home page (its full list is a search). Titles name the agency in words of their own, so no agency is given.",
    reports: reports.sort(newestFirst),
  };
}

export const READERS: Record<ReaderId, (get: Get) => Promise<ReaderResult>> = {
  ca: california,
  dc: districtOfColumbia,
  mn: minnesota,
  tx: texas,
};
