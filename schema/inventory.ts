// data/inventory/<placeId>.json: what each place publishes (checkbook, budgets, payroll, ...), as
// the inventory agents found it. Read by scripts/queue.ts (the work queue) and
// pipeline/payroll/gaps.ts (the payroll gaps). The values are as loosely typed as the agents
// wrote them, so this schema names each form a value takes: `exists` is "yes", "no", "partial" or
// "unknown"; `machine_readable` is true, false, "partial", "unknown" or null; and so on.
import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "an ISO date");

/** "partial", "unknown", or either with a note: "unknown (not fetched this pass)". */
const hedge = z.string().regex(/^(partial|unknown)( \(.+\))?$/, '"partial" or "unknown"');

const item = z.strictObject({
  exists: z.enum(["yes", "no", "partial", "unknown"]),
  /** "" or null when nothing was found. */
  url: z.string().nullable(),
  format: z.string().nullable(),
  machine_readable: z.union([z.boolean(), hedge, z.null()]),
  reachable_from_workspace: z.union([z.boolean(), hedge, z.null()]),
  years: z.string().nullable().optional(),
  update_frequency: z.string().nullable().optional(),
  notes: z.string().nullable(),
  dataset_ids: z.array(z.string().min(1)).optional(),
  ids: z.array(z.string().min(1)).optional(),
  api: z.string().min(1).optional(),
  file_urls: z.array(z.string().min(1)).optional(),
  service_url: z.string().min(1).optional(),
  /** Set when the source can't be read by a pipeline; blockedReason says why. */
  blocked: z.literal(true).optional(),
  blockedReason: z.string().min(1).optional(),
});

const checkBlocked = (i: { blocked?: true | undefined; blockedReason?: string | undefined }) =>
  (i.blocked === true) === (i.blockedReason !== undefined);
const blockedMessage = { message: "blocked and blockedReason go together" };

const inventoryItem = item.refine(checkBlocked, blockedMessage);

const PAYROLL_FIELDS = [
  "agency",
  "division",
  "job_title",
  "regular_pay",
  "overtime_pay",
  "other_pay",
  "annual_salary",
  "hire_date",
  "full_part_time",
  "names_present",
] as const;

const payrollItem = item
  .extend({
    /** Which of the payroll fields the source has. */
    fields: z.strictObject(Object.fromEntries(PAYROLL_FIELDS.map((f) => [f, z.boolean()]))),
    /** The publisher's terms in words; "" when none were found. */
    license: z.string(),
    verdict: z.enum(["blocked", "buildable"]),
    checked: isoDate,
  })
  .refine(checkBlocked, blockedMessage);
export type InventoryPayrollItem = z.infer<typeof payrollItem>;

export const inventoryFileSchema = z.strictObject({
  /** Two-digit state or seven-digit city FIPS code; some state files hold it as a number (1). */
  placeId: z.union([z.string().regex(/^(\d{2}|\d{7})$/), z.number().int().min(1).max(78)]),
  name: z.string().min(1),
  kind: z.enum(["state", "state-equivalent", "city"]),
  checked: isoDate,
  /** Minneapolis only: what the earlier Minneapolis site cited, by kind of source. */
  existing_site_sources: z.record(z.string(), z.string()).optional(),
  items: z.strictObject({
    checkbook: inventoryItem,
    budget_enacted: inventoryItem,
    budget_proposed: inventoryItem,
    payroll: payrollItem,
    grants: inventoryItem,
    contracts: inventoryItem,
    property_tax: inventoryItem,
    capital_debt: inventoryItem,
    revenue_detail: inventoryItem,
    acfr: inventoryItem,
    open_data_portal: inventoryItem,
    other_notable: inventoryItem,
    /**
     * Budget against actual spending, or budget by program, published machine-readable
     * (pipeline/budgets/run-execution.ts): what was found, robots.txt and terms, and the verdict.
     */
    budget_execution: inventoryItem.optional(),
    /** States only: the state auditor's own report list (pipeline/auditor-reports/offices.ts). */
    auditor_reports: inventoryItem.optional(),
    /** Minnesota only: the earlier Minnesota site's declared sources, as one item. */
    existing_site_sources: inventoryItem.optional(),
  }),
  summary: z.string().min(1),
});
export type InventoryFile = z.infer<typeof inventoryFileSchema>;
export type InventoryItem = z.infer<typeof inventoryItem>;

/** A file's place id as a string: "01" for a file that holds 1. */
export const inventoryPlaceId = (file: InventoryFile): string =>
  String(file.placeId).padStart(2, "0");
