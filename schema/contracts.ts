// Shape of a place's contracts file, data/contracts/<place id>.json: the contracts and purchase
// orders a state or city government publishes as a dataset, summed by year (docs/contracts-method.md).
//
// Each dataset keeps its publisher's own definitions, stated in words in the file:
// - which year a contract counts in (`basis`): the year it was awarded or approved, the year its
//   term starts, the year an order was committed, or, for a list of contracts that are active now,
//   one period named by the date of the list;
// - what its value is (`value`): most sources hold a contract's maximum or not-to-exceed amount
//   over its whole life, which is a ceiling, not money spent; purchasing data holds amounts
//   ordered or committed.
// Contract values are not payments: they are never added to a checkbook's figures, and datasets
// of one place are never added to each other.
//
// Privacy: vendors are named only when the name reads as an organization (the checkbook layer's
// detector); everyone else, sole proprietors included, is one line, "not named".
import { z } from "zod";
import { ValidationError } from "./validate.ts";
import { firstOf, itemAt } from "../shared/must.ts";

export const CONTRACTS_SCHEMA_VERSION = 1;

/** Vendors listed by name per year. */
export const CONTRACT_VENDOR_ROWS = 25;
/** Methods or types listed by name per year; the rest are one line. */
export const CONTRACT_METHOD_ROWS = 12;
/** Years kept per dataset, the latest last. */
export const CONTRACT_YEARS = 12;

const dollars = z.number().int().refine(Number.isSafeInteger, "amount out of range");
const count = z.number().int().nonnegative();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date");
const sourceIds = z.array(z.string().min(1)).min(1);

const vendor = z.strictObject({
  name: z.string().min(1),
  amount: dollars,
  /** Contracts or orders counted for the vendor. */
  count,
  /** "o" organization, "g" government, as its name reads. */
  kind: z.enum(["o", "g"]),
});

/** The largest vendors by name, then everyone else in two lines. */
const vendors = z.strictObject({
  rows: z.array(vendor).max(CONTRACT_VENDOR_ROWS),
  /** Organizations not among the rows. */
  otherNamed: dollars,
  /** Not named: names that read as people or aren't confirmed as organizations, and rows the
   *  source holds without a vendor. */
  notNamed: dollars,
  /** Contracts or orders in the "not named" line. */
  notNamedCount: count,
});

const group = z.strictObject({ name: z.string().min(1), amount: dollars, count });

const period = z.strictObject({
  /** The year (calendar or fiscal, by `yearKind`) or, for a list of active contracts, the year of
   *  the list's date. */
  year: z.number().int().min(1990).max(2100),
  /** In words: "Fiscal year 2026 (July 2025 to June 2026)", "Active on December 15, 2026". */
  label: z.string().min(1),
  /** False for a year still under way or still being entered. */
  complete: z.boolean(),
  count,
  total: dollars,
  /** Every agency, the largest first; rows the source holds without one are "Not recorded".
   *  Null when the source has no agency field. */
  byAgency: z.array(group).min(1).nullable(),
  vendors,
  /** By the source's method or type field, the largest first; null without one. */
  byMethod: z
    .strictObject({
      rows: z.array(group).max(CONTRACT_METHOD_ROWS),
      other: dollars,
      otherCount: count,
    })
    .nullable(),
});

const dataset = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  publisher: z.string().min(1),
  /** The dataset's own page. */
  url: z.url(),
  /** What a row is. */
  record: z.enum(["contracts", "purchase_orders", "purchasing"]),
  /** How a contract is placed in a year. */
  basis: z.enum(["awarded", "started", "committed", "active"]),
  yearKind: z.enum(["calendar", "fiscal"]),
  /** The source's own definition of the year a row counts in, in words. */
  yearDefinition: z.string().min(40),
  /** What the amounts are. */
  value: z.enum(["ceiling", "award", "committed"]),
  /** The source's own definition of the amount, in words. */
  valueDefinition: z.string().min(40),
  /** What the dataset covers and leaves out, in words. */
  coverage: z.string().min(40),
  /** The source's agency field, in words ("Department"); null when it has none. */
  agencyField: z.string().min(1).nullable(),
  /** The source's field the methods come from, in words ("Procurement type"); null without one. */
  methodField: z.string().min(1).nullable(),
  /** When the publisher last changed the data. */
  asOf: isoDate,
  periods: z.array(period).min(1).max(CONTRACT_YEARS),
  sourceIds,
  notes: z.array(z.string().min(1)),
});

export const contractsFileSchema = z
  .strictObject({
    schemaVersion: z.literal(CONTRACTS_SCHEMA_VERSION),
    placeId: z.string().regex(/^(\d{2}|\d{7})$/),
    name: z.string().min(1),
    kind: z.enum(["state", "city"]),
    datasets: z.array(dataset).min(1),
    notes: z.array(z.string().min(1)),
  })
  .superRefine((f, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const sum = (xs: readonly { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
    const n = (xs: readonly { count: number }[]) => xs.reduce((s, x) => s + x.count, 0);
    const ids = new Set<string>();
    for (const d of f.datasets) {
      if (ids.has(d.id)) issue(`two datasets named ${d.id}`);
      ids.add(d.id);
      if (
        (d.basis === "active") !==
        (d.periods.length === 1 && firstOf(d.periods).label.startsWith("Active on "))
      )
        issue(`${d.id}: a list of active contracts is one period, "Active on <date>"`);
      if (d.periods.some((p, i) => i > 0 && p.year <= itemAt(d.periods, i - 1).year))
        issue(`${d.id}: years must ascend`);
      for (const p of d.periods) {
        const at = `${d.id} ${p.label}`;
        if ((p.byAgency === null) !== (d.agencyField === null))
          issue(`${at}: agencies and agencyField go together`);
        if (p.byAgency !== null && sum(p.byAgency) !== p.total)
          issue(`${at}: agencies sum to ${sum(p.byAgency)}`);
        if (p.byAgency !== null && n(p.byAgency) !== p.count)
          issue(`${at}: agency counts sum to ${n(p.byAgency)}`);
        const v = p.vendors;
        const vAll = sum(v.rows) + v.otherNamed + v.notNamed;
        if (vAll !== p.total) issue(`${at}: vendors sum to ${vAll}, not ${p.total}`);
        if (n(v.rows) + v.notNamedCount > p.count) issue(`${at}: vendor counts beyond the year's`);
        if (v.rows.some((r, i) => i > 0 && r.amount > itemAt(v.rows, i - 1).amount))
          issue(`${at}: vendors not largest first`);
        if (p.byMethod !== null) {
          const m = p.byMethod;
          if (sum(m.rows) + m.other !== p.total) issue(`${at}: methods don't sum to the total`);
          if (n(m.rows) + m.otherCount !== p.count) issue(`${at}: method counts don't sum`);
        }
        if ((p.byMethod === null) !== (d.methodField === null))
          issue(`${at}: methods and methodField go together`);
      }
    }
  });

export type ContractsFile = z.infer<typeof contractsFileSchema>;
export type ContractDataset = z.infer<typeof dataset>;
export type ContractPeriod = z.infer<typeof period>;
export type ContractGroup = z.infer<typeof group>;

export function validateContractsFile(input: unknown, label = "contracts file"): ContractsFile {
  const result = contractsFileSchema.safeParse(input);
  if (!result.success) throw new ValidationError(label, result.error);
  return result.data;
}
