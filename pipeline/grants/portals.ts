// Feeder 3: a state's or city's own grant-award dataset, where one is published as a file the
// rules let us read (docs/grants-method.md, "Grant datasets", has the triage of every candidate).
// Each is one SoQL query summed on the publisher's server by year and grantee, cached under
// data/raw/grants/ with its sha256; the query URL is the receipt.
import { join } from "node:path";
import { z } from "zod";
import type { GrantPortal } from "../../schema/grants.ts";
import type { Source } from "../../schema/types.ts";
import { csvRecords } from "../lib/csv.ts";
import { fetchRaw } from "../lib/download.ts";
import { sodaQueryUrl, soqlCents } from "../lib/soda.ts";
import { parseJsonText } from "../lib/read-json.ts";
import { RAW_REL_DIR, ROOT } from "./config.ts";
import type { GrantsContext } from "./fetcher.ts";
import { recipientsOf } from "./subawards.ts";

interface PortalConfig {
  id: string;
  placeId: string;
  name: string;
  publisher: string;
  /** The dataset's page. */
  page: string;
  /** A Socrata dataset (`host`, `dataset`), or an ArcGIS feature layer (`arcgisLayer`). */
  host: string;
  dataset: string;
  arcgisLayer?: string;
  /**
   * CSV files to read whole, one per year (California's, whose portal disallows its API to
   * programs but allows the file downloads); summed here by year and grantee.
   */
  csvFiles?: readonly { year: number; url: string }[];
  yearField: string;
  nameField: string;
  amountField: string;
  where: string;
  firstYear: number;
  yearLabel: (year: number) => string;
  coverage: string;
  terms: string;
  notes: string[];
}

export const PORTALS: readonly PortalConfig[] = [
  {
    id: "ca-grants-portal-awards",
    placeId: "06",
    name: "California Grants Portal Grant Awards",
    publisher: "California State Library (California Grants Portal)",
    page: "https://data.ca.gov/dataset/california-grants-portal-grant-awards-2025-2026",
    host: "",
    dataset: "",
    csvFiles: [
      {
        year: 2023,
        url: "https://publish.data.ca.gov/dataset/0ae62873-b7f0-498e-a595-476fa8478b0b/resource/86870d5c-e9fa-46f5-8f86-2a9893662ce1/download/grant-awards-fiscal-year-2022-2023.csv",
      },
      {
        year: 2024,
        url: "https://publish.data.ca.gov/dataset/572d06aa-4f1f-44ad-80a4-167bec020881/resource/018f3523-652d-4197-a4a8-a055bfd1544f/download/grant-awards-fiscal-year-2023-2024.csv",
      },
      {
        year: 2025,
        url: "https://publish.data.ca.gov/dataset/14aca9b5-d384-43eb-ba8e-81fc94aea432/resource/97bbaf09-c935-4897-9529-b8cc56b080a1/download/grant-awards-fiscal-year-2024-2025.csv",
      },
      {
        year: 2026,
        url: "https://publish.data.ca.gov/dataset/270d2b0c-8042-4f2b-ba5a-4ffa1498960b/resource/3b2bd98d-2151-4474-82ad-70741c588b42/download/grant-awards-fiscal-year-2025-2026.csv",
      },
    ],
    yearField: "FiscalYear",
    nameField: "RecipientName",
    amountField: "TotalAwardAmount",
    where: "",
    firstYear: 2023,
    yearLabel: (y) => `State fiscal year ${y} (July ${y - 1} to June ${y})`,
    coverage:
      "Awards that state grantmakers report to the California Grants Portal under AB 132, for grants that close on or after July 1, 2022: each award's total amount, to public agencies, nonprofits, businesses, tribal governments and others. Grantmakers may take up to a year to submit award data, so the latest years are incomplete. Awards, not payments.",
    terms:
      "License not specified on the files (data.ca.gov; the dataset page says Public Access Level: Public, Rights: No restrictions). data.ca.gov's conditions of use say visiting the site is acceptance; terms that bind by use are accepted by the site owner's standing decision of December 17, 2026 (docs/data-terms.md). The files were downloaded from publish.data.ca.gov, whose robots.txt allows them (data.ca.gov's disallows its API, which was not used). Nothing was clicked or submitted.",
    notes: [
      "Awards as grantmakers report them, in the fiscal year of the file they are in; a multi-year award counts in full. Not what was paid, so they don't line up with the checkbook's payments.",
      "Grantmakers may take up to a year to submit award data, so the latest fiscal years hold fewer awards than they will.",
    ],
  },
  {
    id: "md-grant-loan-data",
    placeId: "24",
    name: "State of Maryland Grant and Loan Data",
    publisher: "Maryland Department of Budget and Management",
    page: "https://opendata.maryland.gov/d/absk-avps",
    host: "https://opendata.maryland.gov",
    dataset: "absk-avps",
    yearField: "fiscalyear",
    nameField: "grantee",
    amountField: "amount",
    where: "category = 'Grant'",
    firstYear: 2009,
    yearLabel: (y) => `State fiscal year ${y} (July ${y - 1} to June ${y})`,
    coverage:
      "State aid payments of $50,000 or more in a fiscal year to for-profit and nonprofit entities, as the Department of Budget and Management publishes them; rows marked as grants only (loans, and the few rows with another or no category, are left out). Smaller grants are not in it.",
    terms: "Public domain, as marked on opendata.maryland.gov",
    notes: [
      "Payments of $50,000 or more to one grantee in a fiscal year only, so the totals are less than everything the state granted.",
    ],
  },
  {
    id: "vt-grants-issued",
    placeId: "50",
    name: "State of Vermont Grants Issued",
    publisher: "Vermont Department of Finance and Management",
    page: "https://data.vermont.gov/d/xifk-zskz",
    host: "https://data.vermont.gov",
    dataset: "xifk-zskz",
    yearField: "fiscal_year_issued",
    nameField: "grantee_name",
    amountField: "award_amount",
    where: "fiscal_year_issued IS NOT NULL",
    firstYear: 2014,
    yearLabel: (y) => `State fiscal year ${y} (July ${y - 1} to June ${y}), year issued`,
    coverage:
      "Every grant a State of Vermont department awarded in the year, to any grantee (nonprofits, towns, school districts and businesses), as the annual report required by 32 V.S.A. § 314 lists them. A multi-year grant counts in full in the year it was issued, and later amendments are not reflected, so these are awards, not payments.",
    terms:
      "Public record of the State of Vermont (the annual grants report under 32 V.S.A. § 314); no license is marked on the dataset",
    notes: [
      "Awards in the year issued, in full: not what was paid that year, so they don't line up with the checkbook's payments.",
    ],
  },
  {
    id: "nashville-direct-appropriations",
    placeId: "4752004",
    name: "Direct Appropriation Awards",
    publisher: "Metropolitan Government of Nashville and Davidson County",
    page: "https://data.nashville.gov/datasets/bae7ef97ba18492b9a875e56337a9f55_0",
    host: "",
    dataset: "",
    arcgisLayer:
      "https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Direct_Appropriation_Awards_view/FeatureServer/0",
    yearField: "Fiscal_Year_Ending",
    nameField: "Grantee_Name",
    amountField: "Amount",
    where: "1=1",
    firstYear: 2009,
    yearLabel: (y) => `Fiscal year ending June ${y}`,
    coverage:
      "Direct appropriations: grants the Metro Council appropriates by name to nonprofits in the operating budget. Metro's other grants to organizations (community enhancement, arts and federal pass-through grants) are not in it.",
    terms:
      "Published under Metro Nashville's Open Data Executive Order, as the dataset's license field says",
    notes: ["One kind of grant only: direct appropriations to named nonprofits."],
  },
  {
    id: "seattle-neighborhood-matching-fund",
    placeId: "5363000",
    name: "City of Seattle Neighborhood Matching Funds",
    publisher: "Seattle Department of Neighborhoods",
    page: "https://data.seattle.gov/d/pr2n-4pn6",
    host: "https://data.seattle.gov",
    dataset: "pr2n-4pn6",
    yearField: "award_year",
    nameField: "organization_name",
    amountField: "awarded_amount",
    where: "award_year IS NOT NULL",
    firstYear: 2010,
    yearLabel: (y) => `Award year ${y}`,
    coverage:
      "Awards from one program, the Neighborhood Matching Fund, which matches community groups' own contributions for neighborhood projects. The City's other grants to organizations (human services, arts) are not published as a dataset.",
    terms: "Public domain, as marked on data.seattle.gov",
    notes: ["One program only: a small part of what the City grants to organizations."],
  },
];

const rowsSchema = z.array(z.record(z.string(), z.string()));

function queryOf(p: PortalConfig): string {
  return `SELECT ${p.yearField} AS year, ${p.nameField} AS grantee, sum(${p.amountField}) AS amount, count(*) AS awards WHERE ${p.where} GROUP BY ${p.yearField}, ${p.nameField} ORDER BY ${p.yearField}, ${p.nameField} LIMIT 500000`;
}

/** The same sums as an ArcGIS statistics query: by year and grantee. */
function arcgisUrlOf(p: PortalConfig): string {
  const stats = [
    { statisticType: "sum", onStatisticField: p.amountField, outStatisticFieldName: "amount" },
    { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "awards" },
  ];
  const params = new URLSearchParams({
    where: p.where,
    outStatistics: JSON.stringify(stats),
    groupByFieldsForStatistics: `${p.yearField},${p.nameField}`,
    orderByFields: `${p.yearField},${p.nameField}`,
    f: "json",
  });
  return `${p.arcgisLayer}/query?${params.toString().replace(/\+/g, "%20")}`;
}

const urlOf = (p: PortalConfig) =>
  p.csvFiles !== undefined
    ? p.csvFiles.at(-1)!.url
    : p.arcgisLayer === undefined
      ? sodaQueryUrl(p.host, p.dataset, "json", queryOf(p))
      : arcgisUrlOf(p);

/** "$1,234.50" as cents; a blank amount is none. */
const dollarCents = (s: string | undefined): number =>
  soqlCents((s ?? "").replace(/[$,\s]/g, "") || "0");

/**
 * A portal published as yearly CSV files: every file read whole and summed here by year and
 * grantee. Each row must carry its file's fiscal year ("2025-2026" in the 2026 file), and no award
 * ID may appear twice in a file.
 */
async function readCsvPortal(p: PortalConfig, ctx: GrantsContext) {
  const rows: Record<string, string>[] = [];
  let entry: Awaited<ReturnType<typeof fetchRaw>>["entry"] | undefined;
  for (const f of p.csvFiles ?? []) {
    const raw = await fetchRaw(
      { repoRoot: ROOT, manifest: ctx.manifest, today: ctx.today, offline: ctx.offline },
      f.url,
      `${RAW_REL_DIR}/portals/${p.id}-${f.year}.csv`,
      `${p.name}: fiscal year ${f.year - 1}-${f.year}`,
    );
    entry = raw.entry;
    const byGrantee = new Map<string, { cents: number; awards: number }>();
    const ids = new Set<string>();
    for (const r of csvRecords(raw.bytes.toString("utf8"))) {
      if (r[p.yearField] !== `${f.year - 1}-${f.year}`)
        throw new Error(`${p.id} ${f.year}: a row of fiscal year ${r[p.yearField]}`);
      const id = r.PortalID ?? "";
      if (id === "" || ids.has(id)) throw new Error(`${p.id} ${f.year}: award ID "${id}"`);
      ids.add(id);
      const name = (r[p.nameField] ?? "").trim();
      const g = byGrantee.get(name) ?? { cents: 0, awards: 0 };
      g.cents += dollarCents(r[p.amountField]);
      g.awards += 1;
      byGrantee.set(name, g);
    }
    for (const [name, g] of byGrantee)
      rows.push({
        year: String(f.year),
        ...(name === "" ? {} : { grantee: name }),
        amount: (g.cents / 100).toFixed(2),
        awards: String(g.awards),
      });
  }
  if (entry === undefined) throw new Error(`${p.id}: no files`);
  return { rows, entry };
}

const arcgisSchema = z.object({
  features: z.array(
    z.object({ attributes: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) }),
  ),
  exceededTransferLimit: z.boolean().optional(),
});
const relPathOf = (p: PortalConfig) => `${RAW_REL_DIR}/portals/${p.id}.json`;

async function readPortal(p: PortalConfig, ctx: GrantsContext) {
  if (p.csvFiles !== undefined) return readCsvPortal(p, ctx);
  const raw = await fetchRaw(
    { repoRoot: ROOT, manifest: ctx.manifest, today: ctx.today, offline: ctx.offline },
    urlOf(p),
    relPathOf(p),
    `${p.name}: grants summed by year and grantee`,
  );
  const json = parseJsonText(raw.bytes.toString("utf8"), join(ROOT, relPathOf(p)));
  if (p.arcgisLayer === undefined) return { rows: rowsSchema.parse(json), entry: raw.entry };
  const parsed = arcgisSchema.parse(json);
  if (parsed.exceededTransferLimit === true) throw new Error(`${p.id}: more rows than one answer`);
  const text = (x: unknown) => (x === null || x === undefined ? undefined : String(x));
  const rows = parsed.features.map((f) => {
    const a = f.attributes;
    const out: Record<string, string> = {
      amount: String(a.amount ?? 0),
      awards: String(a.awards ?? 0),
    };
    const year = text(a[p.yearField]);
    const grantee = text(a[p.nameField]);
    if (year !== undefined) out.year = year;
    if (grantee !== undefined) out.grantee = grantee;
    return out;
  });
  return { rows, entry: raw.entry };
}

export async function portalsFor(placeId: string, ctx: GrantsContext): Promise<GrantPortal[]> {
  const out: GrantPortal[] = [];
  for (const p of PORTALS.filter((x) => x.placeId === placeId)) {
    const { rows } = await readPortal(p, ctx);
    const byYear = new Map<number, { name: string | null; cents: number; awards: number }[]>();
    for (const r of rows) {
      const year = Number.parseInt(r.year ?? "", 10);
      if (!Number.isInteger(year) || year < p.firstYear) continue;
      const list = byYear.get(year) ?? [];
      list.push({
        name: r.grantee ?? null,
        cents: soqlCents(r.amount),
        awards: Number(r.awards ?? 0),
      });
      byYear.set(year, list);
    }
    const years = [...byYear.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, list]) => {
        const cents = list.reduce((s, r) => s + r.cents, 0);
        return {
          label: p.yearLabel(year),
          sortKey: year,
          total: Math.round(cents / 100),
          count: list.reduce((s, r) => s + r.awards, 0),
          recipients: recipientsOf(list, cents),
        };
      });
    out.push({
      id: p.id,
      name: p.name,
      publisher: p.publisher,
      url: p.page,
      coverage: p.coverage,
      years,
      sourceIds: [`grants-portal-${p.id}`],
      notes: p.notes,
    });
  }
  return out;
}

export async function portalSources(ctx: GrantsContext): Promise<Source[]> {
  const out: Source[] = [];
  for (const p of PORTALS) {
    const { rows, entry } = await readPortal(p, ctx);
    const years = rows.map((r) => Number.parseInt(r.year ?? "", 10)).filter(Number.isInteger);
    out.push({
      id: `grants-portal-${p.id}`,
      name: p.publisher,
      dataset:
        p.csvFiles !== undefined
          ? `${p.name} (${p.page}), the yearly CSV files read whole and summed by year and grantee: ${p.csvFiles.map((f) => f.url).join(", ")}; the sha256 is the latest file's`
          : `${p.name} (${p.page}), grants summed by year and grantee on the publisher's server: ${p.arcgisLayer === undefined ? queryOf(p) : "an ArcGIS statistics query (the URL)"}`,
      url: urlOf(p),
      coversYear: Math.max(...years),
      retrieved: entry.retrieved,
      sha256: entry.sha256,
      terms: p.terms,
    });
  }
  return out;
}
