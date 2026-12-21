// New York workforce: npx tsx pipeline/payroll/ny/run.ts [--offline]
// Reads the Department of Civil Service's Title and Salary Listing (config.ts), one count of filled
// positions as last updated, summed on the State's server by agency and title, and writes
// data/payroll/36.json and data/sources/payroll/36.json. --offline builds from the cached files only
// and rewrites nothing when nothing changed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import type { Source } from "../../../schema/types.ts";
import {
  validateWorkforceFile,
  type WorkforceRecord,
  type FunctionLine,
} from "../../../schema/workforce.ts";
import { cachedSource } from "../lib/fetch.ts";
import { aggregateYear, yearPeriod } from "../lib/aggregate.ts";
import { aspepFigures, ratio4, treeSumCheck } from "../lib/reconcile.ts";
import {
  MULTIPLE,
  NY,
  NY_ASPEP_BAND,
  NY_BASIS,
  NY_COVERAGE,
  NY_GAPS,
  NY_TERMS,
  nyDefinitions,
} from "./config.ts";
import { fetchNewYork } from "./fetch.ts";
import { agencyName, nyPositions, readGroups } from "./read.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { readSodaRows, sodaMeta } from "../../lib/soda.ts";
import { dateInWords } from "../../../shared/months.ts";
import { entryOf, firstOf } from "../../../shared/must.ts";
import { cellText, count } from "../lib/counted.ts";
import { isMain } from "../../lib/cli.ts";
import { runPayrollPlace } from "../lib/place-runner.ts";

const f = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const metaSchema = sodaMeta.extend({
  license: z.string().nullable(),
  customFields: z
    .object({
      "Dataset Summary": z
        .object({
          "Posting Frequency": z.string().optional(),
          "Time Period": z.string().optional(),
        })
        .optional(),
      Notes: z.object({ Notes: z.string().optional() }).optional(),
    })
    .optional(),
});
type SodaMeta = z.infer<typeof metaSchema>;

export const readMeta = (path: string): SodaMeta => readJson(path, metaSchema);

/** Census's March record for the state government, for its functions. */
function censusRecord(repoRoot: string, year: number): WorkforceRecord {
  const path = join(repoRoot, "data", "workforce", `${NY.placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const r = file.records.find((x) => x.scope === "state_government" && x.year === year);
  if (r === undefined || r.byFunction.kind !== "value")
    throw new Error(`No Census ${year} functions`);
  return r;
}

/** Census functions with no agency in the listing (config.ts NY_ASPEP_BAND says which and why). */
const HIGHER_ED = ["higher_education_instruction", "higher_education_other"];
const JUDICIAL = ["judicial_legal"];
const AUTHORITIES = ["transit", "electric_power", "sea_inland_ports", "air_transportation"];

if (isMain(import.meta))
  await runPayrollPlace({
    place: NY,
    read: fetchNewYork,
    build(raw, o) {
      // The listing as last updated, filed under the calendar year of that update.
      const meta = readMeta(raw.meta.path);
      const updated = meta.dataUpdatedAt.slice(0, 10);
      const year = Number(updated.slice(0, 4));
      const summary = meta.customFields?.["Dataset Summary"];
      if (summary?.["Posting Frequency"] !== "Semi-annually")
        throw new Error(`Posting frequency is now "${summary?.["Posting Frequency"]}"`);
      if (summary["Time Period"] !== "Current") throw new Error("The listing is no longer current");
      if (meta.license !== null) throw new Error(`A license is now attached: "${meta.license}"`);
      if (
        !meta.description.includes(
          "job titles under the jurisdiction of the Department of Civil Service",
        )
      )
        throw new Error("The description has changed");
      const policeNote = meta.customFields?.Notes?.Notes ?? "";
      if (!policeNote.includes("Positions in the State Police are not included"))
        throw new Error("The note on the State Police has changed");

      // Totals, groups and agencies, all summed on the server, must agree.
      const totals = firstOf(readSodaRows(raw.totals.path));
      const filled = count(totals.n, "totals n");
      const groups = readGroups(raw.groups.path);
      const grouped = groups.reduce((s, g) => s + g.n, 0);
      if (grouped !== filled)
        throw new Error(`${grouped} positions in groups, the listing has ${filled}`);
      if (groups.length !== count(totals.filled_titles, "filled titles"))
        throw new Error("Groups differ from the titles with a filled position");
      if (count(totals.titles, "titles") !== count(totals.codes, "codes"))
        throw new Error("The listing no longer has one row per title code");
      if (new Set(groups.map((g) => g.title)).size !== groups.length)
        throw new Error("A title name is in more than one group");
      const server = new Map<string, number>();
      readSodaRows(raw.agencies.path).forEach((r, i) => {
        const n = count(r.n, `agencies row ${i + 1}`);
        if (n > 0)
          server.set(
            agencyName(cellText(r.agency_code) || null, cellText(r.agency_description)),
            n,
          );
      });
      const ours = new Map<string, number>();
      for (const g of groups) ours.set(g.agency, (ours.get(g.agency) ?? 0) + g.n);
      if (ours.size !== server.size || [...server].some(([a, n]) => ours.get(a) !== n))
        throw new Error("Filled positions by agency differ from the server's sums");

      const period = yearPeriod(NY_BASIS, year);
      const y = aggregateYear({
        period,
        // The day the Department last updated the listing (its metadata's dataUpdatedAt), which the
        // pages print as the roster's date ("last updated"). Not the year's last day.
        headcountDate: updated,
        positions: nyPositions(groups),
        // No pay in the listing: no earnings rows.
        earnings: [],
        dedupe: "sum",
        detail: true,
      });
      console.log(
        `${year}: ${f(filled)} filled positions in ${f(groups.length)} titles, ${server.size} agency codes, last update ${updated}, ${y.agencies.length} agencies listed`,
      );

      // What the notes say about the listing, worked out from the groups.
      const sumWhere = (pred: (g: (typeof groups)[number]) => boolean) =>
        groups.filter(pred).reduce((s, g) => s + g.n, 0);
      const multiple = groups.filter((g) => g.code === MULTIPLE);
      const multipleN = sumWhere((g) => g.code === MULTIPLE);
      if (pct(multipleN, filled) !== 48)
        throw new Error("The share under Multiple Agencies is no longer 48 percent (NY_COVERAGE)");
      const topMultiple = [...multiple].sort((a, b) => b.n - a.n).slice(0, 4);
      const families = groups.filter(
        (g, i, all) =>
          g.code !== null &&
          g.code !== MULTIPLE &&
          g.code.endsWith("XXX") &&
          !g.agency.startsWith("Agency code") &&
          all.findIndex((x) => x.code === g.code) === i,
      ).length;
      const unnamed = groups.filter((g) => g.agency.startsWith("Agency code"));
      const unnamedCodes = new Set(unnamed.map((g) => g.code)).size;
      const unnamedN = sumWhere((g) => g.agency.startsWith("Agency code"));
      const noAgencyN = sumWhere((g) => g.code === null);
      const noAgencyTitles = groups.filter((g) => g.code === null).length;
      const police = server.get("State Police, Division of");
      const troopers = sumWhere(
        (g) => g.agency === "State Police, Division of" && g.title === "Trooper State Police",
      );
      if (police === undefined || troopers === 0) throw new Error("No State Police positions");
      const seasonal = sumWhere((g) => g.level === "Seasonal Title Only");
      const elected = sumWhere((g) => g.level === "Elected Official");
      const appointed = sumWhere((g) => g.level === "Appointed Official");
      const juris = (j: string) => sumWhere((g) => g.jurisdiction === j);
      const suny = server.get("SUNY-Admin,Coll+Univs");
      if (suny === undefined) throw new Error("No SUNY agency code");
      const sunyAll = sumWhere((g) => g.code !== null && g.code.startsWith("28"));
      const faculty = groups.filter((g) => /\b(professor|lecturer)\b/i.test(g.title));
      if (faculty.length > 0)
        throw new Error(
          `The listing now has faculty titles: ${faculty.map((g) => g.title).join(", ")}`,
        );
      const absent = [
        /court/i,
        /legislat/i,
        /assembly/i,
        /senate/i,
        /metropolitan transportation/i,
        /\bMTA\b/,
        /power authority/i,
      ];
      for (const a of server.keys())
        if (absent.some((re) => re.test(a)))
          throw new Error(`The listing now has an agency "${a}"`);

      // SUNY's employees, fall by sector: the state-operated campuses and System Administration.
      const sunyMeta = readMeta(raw.sunyMeta.path);
      const sunyRows = readSodaRows(raw.suny.path).map((r, i) => ({
        year: count(r.year, `suny ${i}`),
        sector: (r.sector ?? "").trim(),
        total: count(r.total, `suny ${i}`),
        faculty: count(r.faculty, `suny ${i}`),
        professional: count(r.professional, `suny ${i}`),
      }));
      const sunyFall = Math.max(...sunyRows.map((r) => r.year));
      const sectors = sunyRows.filter((r) => r.year === sunyFall);
      const known = [
        "Community Colleges",
        "Comprehensive Colleges",
        "Doctoral Institutions",
        "SUNY System",
        "Technology Colleges",
      ];
      if (sectors.length !== known.length || sectors.some((r) => !known.includes(r.sector)))
        throw new Error(`SUNY's sectors have changed: ${sectors.map((r) => r.sector).join(", ")}`);
      const sunyState = sectors
        .filter((r) => r.sector !== "Community Colleges")
        .reduce((s, r) => s + r.total, 0);
      const sunyStaff = sectors
        .filter((r) => r.sector !== "Community Colleges")
        .reduce((s, r) => s + r.faculty + r.professional, 0);

      // Census: the latest survey (March 2025), by function.
      const aspep = aspepFigures(o.repoRoot, NY.placeId);
      const cy = Math.max(...aspep.keys());
      const a = entryOf(aspep, cy);
      const rec = censusRecord(o.repoRoot, cy);
      const lines: Readonly<Record<string, FunctionLine | undefined>> | null =
        rec.byFunction.kind === "value" ? rec.byFunction.lines : null;
      const census = (fns: string[]) =>
        fns.reduce((s, k) => {
          const l = lines?.[k];
          if (l === undefined) throw new Error(`No Census function ${k}`);
          return s + l.ft + l.pt;
        }, 0);
      const higherEd = census(HIGHER_ED);
      const judicial = census(JUDICIAL);
      const authorities = census(AUTHORITIES);
      const rest = a.employees - higherEd - judicial - authorities;
      const restRatio = Math.round((filled / rest) * 100) / 100;
      const partTime =
        rec.totals.partTimeEmployees.kind === "value" ? rec.totals.partTimeEmployees.amount : null;
      const r = ratio4(y.headcount, a.employees);
      const ok = r >= NY_ASPEP_BAND.min && r <= NY_ASPEP_BAND.max;
      const months = (year - cy) * 12 + Number(updated.slice(5, 7)) - 3;
      // The figures quoted in NY_ASPEP_BAND.justification still hold.
      if (
        cy !== 2025 ||
        a.employees !== 277_366 ||
        higherEd !== 79_926 ||
        judicial !== 20_919 ||
        authorities !== 20_500 ||
        rest !== 156_021 ||
        restRatio !== 0.96 ||
        sunyFall !== 2025 ||
        sunyState !== 70_151 ||
        suny !== 5_872 ||
        months !== 19 ||
        updated !== "2026-10-02"
      )
        throw new Error("Figures quoted in the band's justification have changed");
      const reconciliation: PayrollReconciliation[] = [
        treeSumCheck(y, NY.groupsSourceId),
        {
          check: "aspep_headcount",
          year,
          ours: y.headcount,
          theirs: a.employees,
          ratio: r,
          status: ok ? "explained" : "fail",
          note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${NY_ASPEP_BAND.min.toFixed(2)}–${NY_ASPEP_BAND.max.toFixed(2)}): ${f(y.headcount)} filled positions in the Title and Salary Listing, last updated ${dateInWords(updated)}, against Census's ${f(a.employees)} state government employees in March ${cy}, its latest survey. ${NY_ASPEP_BAND.justification}`,
          sourceId: a.sourceId,
        },
      ];

      const notes = [
        `The Title and Salary Listing is one count of filled positions that the Department of Civil Service replaces about twice a year ("Posting Frequency: Semi-annually"); this is the listing as last updated on ${dateInWords(updated)}, so the site has one count and no series from year to year.`,
        `Every figure was summed on the State's server, by agency and title. The listing holds no names: it counts filled positions in each title, so a person holding two positions would count twice, and it has no pay, hire dates, schedule or appointment type.`,
        `The listing puts each title under one agency, or under "Multiple Agencies" when the title is used in more than one. ${f(multipleN)} filled positions (${pct(multipleN, filled)} percent) are in ${f(multiple.length)} such titles, among them ${topMultiple.map((g) => `${g.title} (${f(g.n)})`).join(", ")}; the listing doesn't say which agencies hold them. Each agency's own count is therefore only its positions in titles no other agency uses, and is not its whole workforce.`,
        `Agency codes ending in XXX are the listing's groupings of a department's main office with its facilities or regions (${families} of them, such as "Corrections - M/O+Facs" and "OPWDD-M/O+Facs"); the names are the listing's own abbreviations. ${unnamedCodes} codes have no name in the listing (${f(unnamedN)} positions) and are shown by code, and ${noAgencyTitles} titles (${f(noAgencyN)} positions) have no agency at all.`,
        `The dataset's notes say "Positions in the State Police are not included in this dataset as that information is maintained by the State Police", but the listing has ${f(police)} filled positions under the Division of State Police, ${f(troopers)} of them troopers; they are counted as listed.`,
        `By jurisdictional class, ${f(juris("Competitive"))} positions are in competitive titles, ${f(juris("Non Competitive"))} non-competitive, ${f(juris("Labor"))} labor, ${f(juris("Exempt"))} exempt and ${f(juris("Unclassified"))} unclassified. ${f(seasonal)} are in titles the Department marks "Seasonal Title Only", ${f(appointed)} in appointed officials' titles and ${f(elected)} in elected officials' titles. The listing has no appointment type, so temporary and seasonal appointments aren't counted as such.`,
        `SUNY's campuses appear as "SUNY-Admin,Coll+Univs" (${f(suny)} positions) and ${sunyAll - suny > 0 ? `${f(sunyAll - suny)} more under single campus codes` : "no single campus code"}: classified titles such as nurses at its hospitals. SUNY reports ${f(sunyState)} employees at its state-operated campuses and System Administration in fall ${sunyFall}, ${f(sunyStaff)} of them faculty and professional staff in its own categories; the listing has no professor or lecturer title.`,
        `Census's March ${cy} survey counted ${f(a.employees)} state government employees, ${partTime === null ? "" : `${f(partTime)} of them part-time, and `}${f(higherEd)} in higher education, ${f(judicial)} in judicial and legal work and ${f(authorities)} in transit, electric power, ports and airports. Without those functions Census counts ${f(rest)}, and the listing's ${f(filled)} filled positions are ${restRatio.toFixed(2)} of that. Census classes employees by function rather than agency, so this is a close comparison, not an identity.`,
        "The State's public authorities report their own employees' pay: the Authorities Budget Office publishes state authorities' salaries by each authority's fiscal year, and the Metropolitan Transportation Authority publishes its payroll month by month from January 2025. They count different organizations on different dates from this listing, so they are not added to it here.",
      ];

      const updatedWords = dateInWords(updated);

      const T = "New York State Department of Civil Service, Title and Salary Listing";
      const src = (
        id: string,
        name: string,
        dataset: string,
        c: Parameters<typeof cachedSource>[0],
      ) => cachedSource(c, { id, name, dataset, coversYear: year, terms: NY_TERMS });
      const sources: Source[] = [
        src(
          NY.metaSourceId,
          T,
          `The dataset's metadata on data.ny.gov (${NY.page}): its description, notes, posting frequency (semi-annually) and last update`,
          raw.meta,
        ),
        src(
          NY.groupsSourceId,
          T,
          "Filled positions by agency and title, summed on the State's server (SoQL GROUP BY), with each title's job level and jurisdictional class",
          raw.groups,
        ),
        src(
          NY.agenciesSourceId,
          T,
          "Titles and filled positions by agency, summed on the State's server (SoQL GROUP BY), which the agency and title sums equal agency by agency",
          raw.agencies,
        ),
        src(
          NY.totalsSourceId,
          T,
          "The listing's titles, titles with a filled position, filled positions and agency codes, summed on the State's server",
          raw.totals,
        ),
        src(
          NY.sunySourceId,
          "State University of New York, SUNY Employees By Employment Status",
          `SUNY System Administration's employees by fall and campus sector (r7v3-sp8n, last updated ${dateInWords(sunyMeta.dataUpdatedAt.slice(0, 10))}), summed on the State's server: for the Census comparison only`,
          raw.suny,
        ),
      ];

      for (const c of reconciliation.filter((x) => x.check.startsWith("aspep")))
        console.log(`${c.check} ${c.year}: ${c.ratio} (${f(c.ours)} / ${f(c.theirs)})`);
      for (const n of notes) console.log(`NOTE: ${n}`);
      return {
        meta: {
          placeId: NY.placeId,
          name: NY.name,
          kind: "state",
          publisher: NY.publisher,
          yearBasis: NY_BASIS,
          definitions: nyDefinitions(updatedWords),
          coverage: NY_COVERAGE,
          gaps: NY_GAPS,
          aspepBand: NY_ASPEP_BAND,
          // No pay, hire dates, schedule or appointment type; one current listing that the Department
          // replaces twice a year ("Posting Frequency: Semi-annually"), dated by its own last update.
          // No level between agency and title. The listing counts filled positions, not people, and
          // two of its "agencies" are its own groupings, not agencies.
          fields: {
            schedule: { kind: "none" },
            temporary: false,
            headcount: { kind: "roster", cadence: "semiannual", updated: "stated" },
          },
          labels: { headcount: { one: "filled position", many: "filled positions" } },
          groupings: [
            {
              agency: "multiple-agencies",
              note: "the listing's heading for titles used by more than one agency, counted once each; it doesn't say which agencies hold those positions, so each agency's own figure is only its positions in titles no other agency uses.",
            },
            {
              agency: "no-agency-given",
              note: "titles the listing gives no agency.",
            },
          ],
          notes,
        },
        years: [y],
        receipts: () => ({
          headcount: {
            sourceId: NY.groupsSourceId,
            query: `Title and Salary Listing (t3vp-5tka), filled_positions summed by agency_code, agency_description and title_name on the State's server: ${f(filled)} filled positions in ${f(groups.length)} titles`,
          },
          wages: {
            sourceId: NY.metaSourceId,
            query:
              "The listing has no pay column (no salary, rate, regular, overtime or other pay); only each title's salary grade",
          },
        }),
        reconciliation,
        sources,
      };
    },
  });
