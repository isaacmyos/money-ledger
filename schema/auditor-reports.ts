// A light index of a state's own auditor's reports: data/auditor-reports/<fips>.json, with the
// title, date, agencies audited (where the list names them) and link of each report, as the auditor's
// own list gives them. Built by pipeline/auditor-reports/ only from lists a program may read: a
// JSON feed, a sitemap or a plain HTML list that robots.txt allows, on a site whose terms allow it.
// Method: docs/findings-method.md, "State auditor reports".
import { z } from "zod";
import { itemAt } from "../shared/must.ts";

/** A day ("2026-12-10"), or a month ("2026-11") or year ("2026") where the list gives only that. */
export const reportDate = z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/);

export const auditorReport = z.strictObject({
  title: z.string().min(3).max(400),
  date: reportDate,
  /** The agencies audited, as the list names them; empty where the list doesn't name one. */
  agencies: z.array(z.string().min(2)).max(12),
  /** The auditor's kind of report, as the list labels it ("Performance audit"); null if none. */
  kind: z.string().min(2).nullable(),
  url: z.url().startsWith("https://"),
});

export const auditorReportsFile = z.strictObject({
  schemaVersion: z.literal(1),
  placeId: z.string().regex(/^\d{2}$/),
  name: z.string().min(1), // the state
  office: z.string().min(3), // "California State Auditor"
  officeUrl: z.url().startsWith("https://"),
  /** The list the index is read from, as a reader can open it. */
  listUrl: z.url().startsWith("https://"),
  /** What the list covers: "Every report the office has posted since 2023", "The 7 latest". */
  covers: z.string().min(10),
  sourceIds: z.array(z.string().min(1)).min(1), // ids in data/sources/auditor-reports.json
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reports: z.array(auditorReport).min(1), // newest first
});

export type AuditorReport = z.infer<typeof auditorReport>;
export type AuditorReportsFile = z.infer<typeof auditorReportsFile>;

export function validateAuditorReportsFile(
  input: unknown,
  label = "auditor reports file",
): AuditorReportsFile {
  const result = auditorReportsFile.safeParse(input);
  if (!result.success) throw new Error(`${label}: ${z.prettifyError(result.error)}`);
  const f = result.data;
  for (let i = 1; i < f.reports.length; i++)
    if (itemAt(f.reports, i).date.slice(0, 7) > itemAt(f.reports, i - 1).date.slice(0, 7))
      throw new Error(`${label}: reports are not newest first at ${itemAt(f.reports, i).title}`);
  const urls = new Set<string>();
  for (const r of f.reports) {
    if (urls.has(r.url)) throw new Error(`${label}: ${r.url} is listed twice`);
    urls.add(r.url);
  }
  return f;
}
