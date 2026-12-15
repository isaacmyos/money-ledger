// Manchester checkbook: npx tsx pipeline/checkbooks/manchester/run.ts [--offline] [--review] [--rules]
// Reads the City's yearly "Combined Departmental Expenditures" lists (FY2010-FY2025), sums them by
// department, description and vendor, checks FY2025 against the same rows published a second time
// on the departments' own pages and the "Misc" list, compares each year with Census city-government
// general expenditure, and writes data/checkbooks/3345140.json.
//
// What the lists are, from their own words and their values (read December 14, 2026):
// - Each year's page says: "Accounts payable expenditures by vendor within department totaling
//   $10,000 and above for fiscal year <year>." The same sentence, with the same threshold, heads
//   every year from FY2010 to FY2025, so every year has one scope.
// - One row per department, description and vendor: Department Name, Description (the account's
//   name, such as "Electricity" or "Construction Contracts", or for many capital rows the
//   project's name), Vendor, Vendor Number and Amount, the year's total. No dates, no payment
//   numbers, no account codes. Rows are totals, not payments.
// - Every row is $10,000 or more except one: FY2013's Aviation "Insurance - CGL" row of $3,500, to
//   a vendor whose Aviation rows add up to more than $10,000 (the threshold is by vendor within
//   department). No negative amounts. A few department, description and vendor combinations
//   appear twice (under two vendor numbers); they are summed. Vendor numbers have nine digits,
//   written without their leading zeros in some FY2012 and FY2020 rows; they are padded.
// - Two FY2023 rows (Office of Youth Services) are shifted one column left: the vendor's name sits
//   under Description and its number under Vendor, with Vendor Number blank. They are read as
//   vendor and number, with the description "Not recorded".
// - Purchasing-card purchases are listed by merchant ("P-CARD <merchant>", "BMO <merchant>") under
//   the card issuer's vendor number; payments to the issuer ("BANK OF AMERICA") are card statements.
// - "Waterworks" (Manchester Water Works) has rows from FY2010 to FY2023 and none in FY2024 or
//   FY2025; no other department takes its place.
// - There is no school department: the Manchester School District's payments are not in the lists.
import { readFileSync } from "node:fs";
import type {
  CheckbookFile,
  CheckbookReconciliation,
  CheckbookYear,
} from "../../../schema/checkbook.ts";
import type { Source } from "../../../schema/types.ts";
import { assembleYear, type AgencyInput, type CategoryInput } from "../lib/assemble.ts";
import { censusStateSpending } from "../lib/census.ts";
import { checkRules, mapCategory, UNMAPPED_RULE } from "../lib/category-map.ts";
import { parseCents } from "../lib/normalize.ts";
import { printHeldForReview, REPO_ROOT, runOptions, writeOutputs } from "../lib/output.ts";
import { buildPayees, classifyPayee } from "../lib/privacy.ts";
import { internalChecks, ratioChecks } from "../lib/reconcile.ts";
import { PRIVACY_RULES } from "../lib/rules-text.ts";
import { sourceFromManifest } from "../lib/sources.ts";
import { MAN_CATEGORY_RULES } from "./categories.ts";
import {
  CHECK_DIR,
  isCityUnit,
  MAN,
  MAN_CHECK_PAGES,
  MAN_FIRST_YEAR,
  MAN_LAST_YEAR,
  MAN_PAGES,
  MAN_PRIVACY,
  manAgencyName,
  manCleanName,
  pageRelPath,
  pageUrl,
} from "./config.ts";
import { fetchPage, saveManifest } from "./fetch.ts";

/** Largest share of a year's dollars allowed to fall to the "unmapped" rule. */
const MAX_UNMAPPED_SHARE = 0.001;

export const listSourceId = (fy: number) => `manchester-departmental-expenditures-${fy}`;
export const CHECK_SOURCE_ID = "manchester-departmental-expenditures-2025-pages";

export const HEADER = ["Department Name", "Description", "Vendor", "Vendor Number", "Amount"];

/** One row of a list. */
export interface ManRow {
  department: string;
  description: string;
  vendor: string;
  vendorNumber: string;
  cents: number;
}

/** A parsed list page: its heading, its introductory sentence and its rows. */
export interface ManList {
  title: string;
  intro: string;
  rows: ManRow[];
  /** Rows read with the column shift described at the top of this file. */
  shifted: number;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

/** A cell's text: tags removed, entities decoded, spaces collapsed. */
export function cellText(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);|&[a-z]+;|&#39;/g, (e, n: string | undefined) =>
      n ? String.fromCharCode(Number(n)) : (ENTITIES[e] ?? e),
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Amount as the lists write it ("$1,234.56"); never negative in these lists. */
export function amountCents(text: string): number {
  if (!/^\$\d{1,3}(,\d{3})*\.\d{2}$/.test(text)) throw new Error(`Not an amount: "${text}"`);
  return parseCents(text);
}

/** Parse one list page: the table with id ending "grdData", one row per <tr>. */
export function parseList(html: string, label: string): ManList {
  const title = cellText(/class="Head">([^<]*)</.exec(html)?.[1] ?? "");
  const intro = cellText(/(Accounts payable[^<]*)</.exec(html)?.[1] ?? "");
  const tables = [...html.matchAll(/<table[^>]*id="[^"]*grdData"[^>]*>([\s\S]*?)<\/table>/g)];
  if (tables.length !== 1) throw new Error(`${label}: ${tables.length} data tables`);
  const trs = [...tables[0]![1]!.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]!);
  const header = [...trs[0]!.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => cellText(m[1]!));
  if (JSON.stringify(header) !== JSON.stringify(HEADER))
    throw new Error(`${label}: header ${JSON.stringify(header)}`);
  if (/Page\$/.test(html)) throw new Error(`${label}: the table is paged`);
  const rows: ManRow[] = [];
  let shifted = 0;
  for (const [i, tr] of trs.slice(1).entries()) {
    const c = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => cellText(m[1]!));
    if (c.length !== 5) throw new Error(`${label}: row ${i + 1} has ${c.length} cells`);
    const department = c[0]!;
    let [description, vendor, vendorNumber] = [c[1]!, c[2]!, c[3]!];
    if (vendorNumber === "" && /^\d{1,9}$/.test(vendor)) {
      [description, vendor, vendorNumber] = ["Not recorded", description, vendor];
      shifted += 1;
    }
    if (!/^\d{1,9}$/.test(vendorNumber))
      throw new Error(`${label}: row ${i + 1} vendor number "${vendorNumber}"`);
    // Some years write the number without its leading zeros ("39427" for "000039427").
    vendorNumber = vendorNumber.padStart(9, "0");
    if (department === "" || description === "" || vendor === "")
      throw new Error(`${label}: row ${i + 1} has an empty cell`);
    rows.push({ department, description, vendor, vendorNumber, cents: amountCents(c[4]!) });
  }
  return { title, intro, rows, shifted };
}

/** The sentence every yearly list opens with; a year whose page says otherwise stops the run. */
export const scopeSentence = (fy: number) =>
  `Accounts payable expenditures by vendor within department totaling $10,000 and above for fiscal year ${fy}.`;

export function readYearList(path: string, fy: number): ManList {
  const list = parseList(readFileSync(path, "utf8"), `FY${fy}`);
  if (list.title !== `${fy} Combined Departmental Expenditures`)
    throw new Error(`FY${fy}: heading "${list.title}"`);
  if (list.intro !== scopeSentence(fy)) throw new Error(`FY${fy}: scope "${list.intro}"`);
  return list;
}

/** What a payee is, for the category rules: city, person, government, organization or unknown. */
export function payeeKind(name: string): string {
  if (isCityUnit(name)) return "city";
  const cls = classifyPayee(manCleanName(name), [], MAN_PRIVACY);
  if (cls.bucket === "individual") return "person";
  if (cls.bucket === "candidate")
    return cls.kind === "government" ? "government" : cls.verified ? "organization" : "unknown";
  return "unknown";
}

const dollars = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${Math.abs(Math.round(cents / 100)).toLocaleString("en-US")}`;
const count = (n: number) => n.toLocaleString("en-US");

interface Built {
  year: CheckbookYear;
  redaction: ReturnType<typeof assembleYear>["redaction"];
}

export function buildYear(fy: number, list: ManList): Built {
  const totalCents = list.rows.reduce((s, r) => s + r.cents, 0);
  const kinds = new Map<string, string>();
  const kindOf = (vendor: string) => {
    let k = kinds.get(vendor);
    if (k === undefined) kinds.set(vendor, (k = payeeKind(vendor)));
    return k;
  };
  const agencies: AgencyInput[] = [];
  const categories: CategoryInput[] = [];
  const payeeCents = new Map<string, number>();
  // Who each department paid, for the payee ledger.
  const pairs: { name: string; cents: number; agency: string }[] = [];
  for (const r of list.rows) {
    pairs.push({ name: r.vendor, cents: r.cents, agency: r.department });
    agencies.push({ name: r.department, cents: r.cents, count: null });
    const mapped = mapCategory(MAN_CATEGORY_RULES, {
      code: r.description,
      name: r.description,
      agency: r.department,
      program: r.vendor,
      payeeType: kindOf(r.vendor),
    });
    categories.push({ code: r.description, name: r.description, ...mapped, cents: r.cents });
    payeeCents.set(r.vendor, (payeeCents.get(r.vendor) ?? 0) + r.cents);
  }
  const unmapped = categories
    .filter((c) => c.rule === UNMAPPED_RULE)
    .reduce((s, c) => s + Math.abs(c.cents), 0);
  if (unmapped > MAX_UNMAPPED_SHARE * totalCents)
    throw new Error(
      `FY${fy}: ${(unmapped / totalCents).toFixed(4)} of dollars are unmapped: ${[
        ...new Set(categories.filter((c) => c.rule === UNMAPPED_RULE).map((c) => c.name)),
      ].join(" | ")}`,
    );

  const payees = buildPayees(
    [...payeeCents.entries()].map(([name, cents]) => ({ name, cents })),
    totalCents,
    MAN_PRIVACY,
    MAN.topPayees,
    manCleanName,
    pairs,
  );
  printHeldForReview(fy, payees.heldForReview);

  const page = MAN_PAGES.find((p) => p.fiscalYear === fy)!;
  const receipt = (query: string, note?: string) => ({
    sourceId: listSourceId(fy),
    query,
    ...(note ? { note } : {}),
  });
  const rows = `${pageUrl(page)}: every row of the table (a plain GET; the list has no paging)`;
  const below = list.rows.filter((r) => r.cents < 1_000_000);
  const notes: string[] = [
    `The list holds ${count(list.rows.length)} rows, each a year's total for one department, description and vendor of $10,000 or more ("${scopeSentence(fy)}"). Payments below that, and every vendor's smaller amounts within a department, are not listed, so the total is far below the City's spending.`,
    "The list has no dates, payment numbers or account codes: there are no months, and counts of payments are not known.",
  ];
  if (below.length > 0)
    notes.push(
      `${count(below.length)} row is below $10,000 (${below.map((r) => `${r.department}, "${r.description}", ${dollars(r.cents)}`).join("; ")}); the vendor's rows in that department add up to more than $10,000, which is how the threshold is applied ("by vendor within department"). It is kept as published.`,
    );
  if (list.shifted > 0)
    notes.push(
      `${count(list.shifted)} rows are published one column to the left (the vendor's name under Description and its number under Vendor, with Vendor Number blank); they are read as vendor and number, with the description recorded as "Not recorded".`,
    );
  if (!list.rows.some((r) => r.department === "Waterworks"))
    notes.push(
      "This year's list has no rows for Manchester Water Works, which has rows in every year from FY2010 to FY2023 ($5.5 to $11.2 million a year); no other department takes its place. The year is complete for the departments it lists, but its total is not comparable with earlier years' on that account.",
    );
  const { year, redaction } = assembleYear({
    fiscalYear: fy,
    startMonth: MAN.fiscalYearStartMonth,
    kind: "City",
    complete: true,
    precision: 1,
    totalCents,
    paymentCount: null,
    agencies,
    agencyName: manAgencyName,
    categories,
    payees,
    monthly: {
      note: "The City's list gives each department's yearly total by description and vendor, with no payment dates, so months cannot be shown.",
    },
    receipts: {
      total: receipt(`${rows}, Amount summed`),
      byAgency: receipt(`${rows}, Amount summed by Department Name`),
      byCategory: receipt(
        `${rows}, Amount summed by Description, Department Name and Vendor`,
        "The list has no account codes; categories are mapped from the Description, the department and the vendor by the rules in pipeline/checkbooks/manchester/categories.ts.",
      ),
      payees: receipt(
        `${rows}, Amount summed by Vendor (the "P-CARD " and "BMO " card prefixes removed)`,
      ),
    },
    notes,
  });
  return { year, redaction };
}

/** The FY2025 cross-check: the departments' own lists and the "Misc" list against the combined. */
export interface CrossCheck {
  pages: number;
  pageRows: number;
  matchedRows: number;
  pageCents: number;
  combinedCents: number;
  departments: string[];
  /** Departments of the combined list that no other page lists. */
  uncovered: { department: string; cents: number }[];
}

const rowKey = (r: ManRow) =>
  [r.department, r.description, r.vendor, r.vendorNumber, r.cents].join("\u0000");

export function crossCheck(combined: ManList, pages: readonly ManList[]): CrossCheck {
  const remaining = new Map<string, number>();
  for (const r of combined.rows) remaining.set(rowKey(r), (remaining.get(rowKey(r)) ?? 0) + 1);
  let pageRows = 0;
  let matchedRows = 0;
  let pageCents = 0;
  const departments = new Set<string>();
  for (const p of pages)
    for (const r of p.rows) {
      pageRows += 1;
      pageCents += r.cents;
      departments.add(r.department);
      const left = remaining.get(rowKey(r)) ?? 0;
      if (left > 0) {
        matchedRows += 1;
        remaining.set(rowKey(r), left - 1);
      }
    }
  const combinedCents = combined.rows
    .filter((r) => departments.has(r.department))
    .reduce((s, r) => s + r.cents, 0);
  const uncovered = new Map<string, number>();
  for (const r of combined.rows)
    if (!departments.has(r.department))
      uncovered.set(r.department, (uncovered.get(r.department) ?? 0) + r.cents);
  return {
    pages: pages.length,
    pageRows,
    matchedRows,
    pageCents,
    combinedCents,
    departments: [...departments].sort(),
    uncovered: [...uncovered.entries()].map(([department, cents]) => ({ department, cents })),
  };
}

const CENSUS_BAND = { min: 0.15, max: 0.5 } as const;
const CENSUS_MAX_DRIFT = 0.1;
const CENSUS_JUSTIFICATION =
  "The list holds only a vendor's yearly total within a department when it is $10,000 or more, so Census city-government general expenditure is three to four times larger. Census counts what the list leaves out: payroll and benefits of every City department, the Manchester School District's spending (about $270 million in FY2024, almost half of Census's figure; the district's payments are not in the list), and all smaller vendor amounts. The list holds some things Census leaves out of general expenditure: bond and loan principal, Manchester Water Works' purchases through FY2023 (Census counts the water utility apart), and payments between City departments. The checkbook sits between a sixth and a half of Census.";

async function main(): Promise<void> {
  checkRules(MAN_CATEGORY_RULES);
  const options = runOptions(MAN.code);
  const years: CheckbookYear[] = [];
  const redactions: ReturnType<typeof assembleYear>["redaction"][] = [];
  const reconciliation: CheckbookReconciliation[] = [];
  const sources: Source[] = [];
  const lists = new Map<number, ManList>();
  for (let fy = MAN_FIRST_YEAR; fy <= MAN_LAST_YEAR; fy++) {
    const page = MAN_PAGES.find((p) => p.fiscalYear === fy)!;
    const path = await fetchPage(options, page.key);
    if (!options.offline) await saveManifest(options.manifest);
    const list = readYearList(path, fy);
    lists.set(fy, list);
    const built = buildYear(fy, list);
    years.push(built.year);
    redactions.push(built.redaction);
    reconciliation.push(...internalChecks(built.year, listSourceId(fy)));
    sources.push(
      sourceFromManifest(options.manifest, pageRelPath(page), {
        id: listSourceId(fy),
        name: "City of Manchester, Departmental Expenditures",
        dataset: `Finance Department, "${page.title}" (fiscal year ${fy}, July 1, ${fy - 1} to June 30, ${fy}): accounts payable expenditures by vendor within department totaling $10,000 and above, every row of the page's table summed`,
        url: pageUrl(page),
        coversYear: fy,
        terms:
          "Public record, published by the City of Manchester on its website with no license attached; the page asks no terms to be accepted (read December 14, 2026)",
      }),
    );
    console.log(
      `FY${fy}: $${built.year.total.toLocaleString("en-US")} from ${count(list.rows.length)} rows`,
    );
  }

  // FY2025: the same rows, published again department by department and in the "Misc" list.
  const checkLists: ManList[] = [];
  for (const page of MAN_CHECK_PAGES) {
    const path = await fetchPage(options, page.key);
    if (!options.offline) await saveManifest(options.manifest);
    const list = parseList(readFileSync(path, "utf8"), page.key);
    if (list.intro !== "" && !list.intro.includes("$10,000 and above for fiscal year 2025."))
      throw new Error(`${page.key}: scope "${list.intro}"`);
    if (!/^2025 /.test(list.title)) throw new Error(`${page.key}: heading "${list.title}"`);
    checkLists.push(list);
  }
  const x = crossCheck(lists.get(2025)!, checkLists);
  const y2025 = years.find((y) => y.fiscalYear === 2025)!;
  const ours = Math.round(x.combinedCents / 100);
  const theirs = Math.round(x.pageCents / 100);
  const ok = x.matchedRows === x.pageRows && x.combinedCents === x.pageCents;
  const uncovered = x.uncovered.map((u) => `${u.department} (${dollars(u.cents)})`).join(", ");
  reconciliation.push({
    check: "published_crosscheck",
    fiscalYear: 2025,
    ours,
    theirs,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? `The City publishes FY2025's rows a second time: ${x.pages} pages (each department's own list, and the "Misc" list of debt service and non-departmental accounts) with ${count(x.pageRows)} rows, every one of which is a row of the combined list, with the same department, description, vendor, number and amount. For the ${x.departments.length} departments they list, the combined list sums to the same amount to the cent. Not published separately: ${uncovered}, so the pages cover ${((100 * x.pageCents) / (y2025.total * 100)).toFixed(1)}% of the year's total.`
      : `The departments' own FY2025 lists differ from the combined list: ${x.matchedRows} of ${x.pageRows} rows match, ${dollars(x.pageCents)} against ${dollars(x.combinedCents)}.`,
    sourceId: CHECK_SOURCE_ID,
  });
  sources.push(
    sourceFromManifest(options.manifest, `${CHECK_DIR}/`, {
      id: CHECK_SOURCE_ID,
      name: "City of Manchester, Departmental Expenditures",
      dataset:
        'The departments\' own "2025 Departmental Expenditures" pages and the "2025 Misc Expenditures" page (fiscal year 2025), every row of each table, compared row by row with the FY2025 combined list',
      url: pageUrl(MAN_CHECK_PAGES.find((p) => p.key === "misc")!),
      coversYear: 2025,
      terms:
        "Public record, published by the City of Manchester on its website with no license attached; the pages ask no terms to be accepted (read December 14, 2026)",
    }),
  );

  const census = censusStateSpending(REPO_ROOT, MAN.placeId, "city_government");
  reconciliation.push(
    ...ratioChecks("census_ratio", years, census, {
      low: CENSUS_BAND.min,
      high: CENSUS_BAND.max,
      maxDrift: CENSUS_MAX_DRIFT,
      explanation: CENSUS_JUSTIFICATION,
    }),
  );

  const file: CheckbookFile = {
    schemaVersion: 1,
    placeId: MAN.placeId,
    state: MAN.state,
    name: MAN.name,
    fiscalYearStartMonth: MAN.fiscalYearStartMonth,
    basis: `The City of Manchester's yearly "Combined Departmental Expenditures" lists for FY${MAN_FIRST_YEAR}-FY${MAN_LAST_YEAR} (${MAN.host}/Government/Departmental-Expenditures/), every row read and summed by department, description and vendor; FY2025 checked row by row against the departments' own lists.`,
    coverage: {
      firstYear: MAN_FIRST_YEAR,
      lastYear: MAN_LAST_YEAR,
      latestCompleteYear: MAN_LAST_YEAR,
      missingYears: [],
      sourceTotal: {
        kind: "none",
        reason:
          "The City's lists print no total, row count or date range: each is a table of rows only. The yearly totals are summed by hand in tests/checkbooks/manchester.test.ts, and FY2025 is checked against the departments' own lists, which publish the same rows again.",
      },
      scope: {
        includes: [
          "Accounts payable payments of the City of Manchester, as each vendor's yearly total within a department, listed only when that total is $10,000 or more: one row per department, description and vendor, fiscal years 2010 to 2025 (July to June).",
          "Every City department that pays through accounts payable, including the airport (Aviation), the Environmental Protection Division (sewer and stormwater), the Highway Department, Facilities, Fleet, Police, Fire, Health, Parks, Planning and Community Development and the Welfare Department, and the citywide accounts: debt service, non-departmental expenses (insurance, workers' compensation, street lighting, the transit subsidy), civic contributions and the downtown special assessment.",
          "Manchester Water Works' payments from FY2010 to FY2023.",
          "Bond and loan principal and interest paid to The Depository Trust Company, banks and the State of New Hampshire's revolving loan funds.",
          "Payments to other City departments and funds, the school district and the transit authority (charges for inspections, repairs, permits and police details, and the transit subsidy).",
          "Purchasing-card purchases, listed by merchant, and card statements paid to the card issuer.",
        ],
        excludes: [
          "Every amount of a vendor within a department that adds up to less than $10,000 in the year: the City lists only larger totals.",
          "Dates: the lists give yearly totals by department, description and vendor, not payments, so there are no months and no payment counts.",
          "Payroll: salaries and wages of City employees are not accounts payable.",
          "The Manchester School District: the lists have no school department.",
          "Manchester Water Works in FY2024 and FY2025: the lists for those years have no Water Works rows.",
          "Fiscal years before 2010, which the City's website does not list, and fiscal year 2026, not posted when the lists were read (December 14, 2026).",
        ],
      },
      censusRatioBand: {
        min: CENSUS_BAND.min,
        max: CENSUS_BAND.max,
        justification: `${CENSUS_JUSTIFICATION} This is the band set in pipeline/checkbooks/manchester/run.ts.`,
      },
    },
    years,
    redactionLog: { rules: PRIVACY_RULES, years: redactions },
    reconciliation,
    notes: [
      "Manchester's fiscal year runs from July 1 to June 30 and is named for the year it ends.",
      "What the City publishes is a list of payee-year totals, not a checkbook of payments: each row is one vendor's total for the year within one department and description, shown only when the vendor's total in the department is $10,000 or more. Smaller payees and smaller amounts are left out, so every total here is a small part of the City's spending, and a payee's total is the sum of its listed rows only.",
      "The threshold and the wording of the list are the same in every year from FY2010 to FY2025, so each year has one scope. Manchester Water Works has rows through FY2023 and none in FY2024 and FY2025; trends across FY2023 and FY2024 include that change.",
      "Categories are mapped from the row's Description, which is the account's name for most rows and a project's name for many capital rows, together with the department and the vendor. Payments to other City departments, the school district and the transit authority are counted as transfers between City accounts.",
      'Purchasing-card purchases are listed under the merchant\'s name with a card prefix ("P-CARD", or "BMO" in some years), under the card issuer\'s vendor number; the prefix is removed so merchants group with their other spellings. Payments to the card issuer itself (Bank of America) are card statements that cover many purchases.',
      "The City's budget books and audited annual reports (ACFRs) are posted under www.manchesternh.gov/Portals/, which the site's robots.txt disallows for all agents, so the lists could not be compared with the City's own audited figures; they are compared with Census.",
      'The FY2025 jump comes from named construction rows, above all the Environmental Protection Division\'s "Cemetery Brook Drain Tunnel" ($26.6 million in FY2025).',
      "People paid by the City appear by name in some rows; they are counted only in payments to individuals, and the name detector errs toward privacy, so some companies named for a person are counted there too.",
    ],
  };
  await writeOutputs(MAN.code, file, sources, options.manifest);
  const failed = reconciliation.filter((r) => r.status === "fail");
  console.log(
    `Wrote data/checkbooks/${MAN.placeId}.json: ${years.length} years, ${failed.length} failed checks`,
  );
  if (process.argv.includes("--rules"))
    for (const y of years)
      if (Array.isArray(y.byCategory))
        for (const cat of y.byCategory)
          for (const s of cat.stateCategories)
            console.log(`${y.fiscalYear}\t${cat.category}\t${s.rule}\t${s.name}\t${s.amount}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
