// Contracts (what governments agreed to pay: ceilings and awards, not spending), capital plans
// and budgets (what they plan to build), and tax breaks (revenue a state forgoes, as its own tax
// expenditure report estimates it).
import { validateCapitalFile } from "../../../schema/capital.ts";
import { capture } from "../../../shared/must.ts";
import { validateContractsFile } from "../../../schema/contracts.ts";
import { validateTaxBreaksFile, type TaxBreakCell } from "../../../schema/tax-breaks.ts";
import { int, text, type Missing } from "../columns.ts";
import { FileRows, type Extractor } from "../emit.ts";
import { usd, val, yearPhrase } from "../facts.ts";
import { possessiveName } from "../../../site/pages/names.ts";

const scopeOf = (kind: string) => (kind === "state" ? "state_government" : "city_government");

/** The year a label like "Fiscal year 2024-25 (July 2024 to June 2025)" ends in, if it says. */
function endYear(label: string, fallback: number | null): number | null {
  const range = /(\d{4})[-–](\d{2,4})\b/.exec(label);
  if (range !== null) {
    const second = capture(range, 2);
    return second.length === 4 ? Number(second) : Number(capture(range, 1).slice(0, 2) + second);
  }
  return fallback;
}

export const contracts: Extractor = {
  def: {
    name: "contracts",
    title: "Contracts",
    description:
      "Contracts and purchase orders from each government's own contract data, by the dataset's own year (the year a contract was awarded, started or committed, as year_basis says), with the count, total value, agencies, 25 largest vendors and procurement methods. Values are ceilings or award amounts (value_kind), not money paid: never add them to spending, and never add datasets together.",
    method: "docs/contracts-method.md",
    extra: [
      text(
        "breakdown",
        "total, count, agency, vendor, vendors_other_named, vendors_not_named, method, methods_other.",
      ),
      text("item_name", "The agency, vendor (an organization) or procurement method."),
      text("vendor_kind", "organization or government."),
      int("contracts", "Contracts or orders in the row."),
      text("contract_dataset", "The dataset's id."),
      text("dataset_name", "The dataset."),
      text("dataset_publisher", "Who publishes it."),
      text("dataset_url", "Its address."),
      text("record", "contracts, purchase_orders or purchasing."),
      text(
        "year_basis",
        "Which date puts a contract in a year: awarded, started, committed, or active (one list of contracts active on a day).",
      ),
      text("year_kind", "calendar or fiscal."),
      text(
        "value_kind",
        "ceiling (the most that can be paid over the contract's life), award or committed.",
      ),
      text("value_definition", "The publisher's own definition of the value."),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total") return null;
    const what =
      r.value_kind === "ceiling"
        ? "with ceilings totaling"
        : r.value_kind === "award"
          ? "awarded for"
          : "committed for";
    return `${String(r.dataset_publisher)}'s ${String(r.dataset_name)} lists ${Number(r.contracts).toLocaleString("en-US")} ${String(r.record).replace(/_/g, " ")} ${what} ${usd(val(r))} for ${yearPhrase(String(r.year_label))}${r.status === "so_far" ? " (so far)" : ""}: contract values, not spending.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/contracts", /^\d+\.json$/)) {
      const f = ctx.read(file, validateContractsFile);
      const p = ctx.place(f.placeId);
      for (const d of f.datasets) {
        const out = new FileRows(ctx, "contracts", file, d.sourceIds);
        const dx = {
          contract_dataset: d.id,
          dataset_name: d.name,
          dataset_publisher: d.publisher,
          dataset_url: d.url,
          record: d.record,
          year_basis: d.basis,
          year_kind: d.yearKind,
          value_kind: d.value,
          value_definition: d.valueDefinition,
        };
        for (const per of d.periods) {
          const base = {
            place: p,
            scope: scopeOf(f.kind),
            year: d.yearKind === "fiscal" ? endYear(per.label, per.year) : per.year,
            yearLabel: per.label,
            ...(d.yearKind === "calendar"
              ? { start: `${per.year}-01-01`, end: `${per.year}-12-31` }
              : {}),
            status: per.complete ? ("final" as const) : ("so_far" as const),
            asOf: per.complete ? null : d.asOf,
            unit: "usd" as const,
          };
          yield out.row({
            ...base,
            measure: "total",
            label: "Total value",
            value: per.total,
            extra: { ...dx, breakdown: "total", contracts: per.count },
          });
          yield out.row({
            ...base,
            measure: "count",
            label: "Contracts or orders",
            value: per.count,
            unit: "count",
            extra: { ...dx, breakdown: "count" },
          });
          for (const a of per.byAgency ?? [])
            yield out.row({
              ...base,
              measure: "agency",
              label: a.name,
              value: a.amount,
              extra: { ...dx, breakdown: "agency", item_name: a.name, contracts: a.count },
            });
          for (const v of per.vendors.rows)
            yield out.row({
              ...base,
              measure: "vendor",
              label: v.name,
              value: v.amount,
              extra: {
                ...dx,
                breakdown: "vendor",
                item_name: v.name,
                vendor_kind: v.kind === "o" ? "organization" : "government",
                contracts: v.count,
              },
            });
          yield out.row({
            ...base,
            measure: "vendors.otherNamed",
            label: "Other named vendors",
            value: per.vendors.otherNamed,
            extra: { ...dx, breakdown: "vendors_other_named" },
          });
          yield out.row({
            ...base,
            measure: "vendors.notNamed",
            label: "Vendors not named",
            value: per.vendors.notNamed,
            extra: { ...dx, breakdown: "vendors_not_named", contracts: per.vendors.notNamedCount },
          });
          if (per.byMethod !== null) {
            for (const m of per.byMethod.rows)
              yield out.row({
                ...base,
                measure: "method",
                label: m.name,
                value: m.amount,
                extra: { ...dx, breakdown: "method", item_name: m.name, contracts: m.count },
              });
            yield out.row({
              ...base,
              measure: "methods.other",
              label: "Other methods",
              value: per.byMethod.other,
              extra: { ...dx, breakdown: "methods_other", contracts: per.byMethod.otherCount },
            });
          }
        }
      }
    }
  },
};

export const capital: Extractor = {
  def: {
    name: "capital",
    title: "Capital plans and budgets",
    description:
      "What governments plan to build: each capital budget, plan or list of active projects, by period (a year, or a multi-year plan, as year_label says), with the total, the agencies, and the 30 largest projects. amount is the dataset's own measure (amount_label: a project's total budget over its life, an appropriation, a year's planned spending), and second, where present, a second column of the same dataset. Capital amounts are plans and budgets, not spending: never add them to spending or across datasets.",
    method: "docs/capital-method.md",
    extra: [
      text("breakdown", "total, count, agency, project, projects_other."),
      text("column", "amount (the dataset's main column) or second (its second column)."),
      text("column_label", "The column's label (amount_label or second_label)."),
      text("column_definition", "The publisher's definition of the column."),
      text("item_name", "The agency or project."),
      text("project_code", "The project's code, where the dataset has one."),
      text("agency_name", "A project's agency."),
      int("projects", "Projects in the row."),
      text("capital_dataset", "The dataset's id."),
      text("dataset_name", "The dataset."),
      text("dataset_publisher", "Who publishes it."),
      text("dataset_url", "Its address."),
      text("record", "capital_budget, capital_plan or active_projects."),
      text("year_definition", "What a period is, in the publisher's terms."),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total" || r.column !== "amount") return null;
    return `${String(r.dataset_publisher)}'s ${String(r.dataset_name)} lists ${Number(r.projects).toLocaleString("en-US")} projects for ${yearPhrase(String(r.year_label))}; their ${String(r.column_label).toLowerCase()} comes to ${usd(val(r))}, a plan, not spending.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/capital", /^\d+\.json$/)) {
      const f = ctx.read(file, validateCapitalFile);
      const p = ctx.place(f.placeId);
      for (const d of f.datasets) {
        const out = new FileRows(ctx, "capital", file, d.sourceIds);
        const dx = {
          capital_dataset: d.id,
          dataset_name: d.name,
          dataset_publisher: d.publisher,
          dataset_url: d.url,
          record: d.record,
          year_definition: d.yearDefinition,
        };
        const cols = [
          { key: "amount" as const, label: d.amountLabel, def: d.amountDefinition },
          ...(d.secondLabel === null
            ? []
            : [{ key: "second" as const, label: d.secondLabel, def: d.secondDefinition }]),
        ];
        for (const per of d.periods) {
          const base = {
            place: p,
            scope: scopeOf(f.kind),
            year: per.year,
            yearLabel: per.label,
            status: "planned" as const,
            asOf: d.asOf,
            unit: "usd" as const,
          };
          yield out.row({
            ...base,
            measure: "count",
            label: "Projects",
            value: per.count,
            unit: "count",
            extra: { ...dx, breakdown: "count" },
          });
          for (const c of cols) {
            const cx = { ...dx, column: c.key, column_label: c.label, column_definition: c.def };
            const pick = (x: { amount: number; second: number | null }) =>
              c.key === "amount" ? x.amount : x.second;
            const v = (x: { amount: number; second: number | null }) => {
              const n = pick(x);
              const missing: Missing | null = n === null ? "not_reported" : null;
              return { value: n, missing };
            };
            yield out.row({
              ...base,
              measure: `${c.key}.total`,
              label: c.label,
              ...v({ amount: per.total, second: per.second }),
              extra: { ...cx, breakdown: "total", projects: per.count },
            });
            for (const a of per.byAgency)
              yield out.row({
                ...base,
                measure: `${c.key}.agency`,
                label: a.name,
                ...v(a),
                extra: { ...cx, breakdown: "agency", item_name: a.name, projects: a.count },
              });
            for (const pr of per.projects)
              yield out.row({
                ...base,
                measure: `${c.key}.project`,
                label: pr.name,
                ...v(pr),
                extra: {
                  ...cx,
                  breakdown: "project",
                  item_name: pr.name,
                  project_code: pr.code,
                  agency_name: pr.agency,
                },
              });
            yield out.row({
              ...base,
              measure: `${c.key}.projectsOther`,
              label: "Other projects",
              ...v(per.otherProjects),
              extra: { ...cx, breakdown: "projects_other", projects: per.otherProjects.count },
            });
          }
        }
      }
    }
  },
};

const CELL_MISSING: Record<Exclude<TaxBreakCell, number>, Missing> = {
  small: "small",
  na: "not_stated",
  none: "not_applicable",
  incl: "included_elsewhere",
};

export const taxBreaks: Extractor = {
  def: {
    name: "tax_breaks",
    title: "Tax breaks (tax expenditure reports)",
    description:
      "Revenue a state forgoes through tax breaks, as its own tax expenditure report estimates each one, by tax and by the report's year columns (some of them forecasts). Each break is estimated on its own: the report itself warns that adding them overstates what repealing them would raise. Cells the report marks rather than estimates are null with missing: small (below the report's stated floor), not_stated (no estimate), not_applicable (not in effect), included_elsewhere (counted in another line).",
    method: "docs/tax-breaks-method.md",
    extra: [
      text(
        "row_kind",
        "break (one tax break), printed_total (a total the report prints) or stated_total (a total the report states in words).",
      ),
      text("table_id", "The report table's id."),
      text("tax", "The tax the table covers."),
      text("table_title", "The table's title."),
      text("ref", "The report's own reference number for the break."),
      text("break_name", "The tax break, as the report names it."),
      text("break_group", "The report's group for the break."),
      text("column_key", "The report's year column."),
      text("report_title", "The report."),
      text("report_publisher", "Who publishes it."),
      text("report_unit", "The report's unit and rounding, in its words."),
      text("small_means", "What the report's small mark means, in its words."),
      text("quote", "For a stated total: the report's words."),
    ],
  },
  fact(r) {
    if (r.value === null || r.row_kind !== "stated_total") return null;
    const label = String(r.measure_label);
    return `${possessiveName(String(r.place_name))} ${String(r.report_title)}, published by ${String(r.report_publisher)}, puts ${label.charAt(0).toLowerCase()}${label.slice(1)} at ${usd(val(r))}; each tax break is estimated on its own, so they don't add up to what repealing them would raise.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/tax-breaks", /^\d+\.json$/)) {
      const f = ctx.read(file, validateTaxBreaksFile);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "tax_breaks", file, f.sourceIds);
      const rx = {
        report_title: f.report.title,
        report_publisher: f.report.publisher,
        report_unit: f.report.unit,
        small_means: f.report.small,
      };
      for (const t of f.tables) {
        const tx = { ...rx, table_id: t.id, tax: t.tax, table_title: t.title };
        const lines = [
          ...t.rows.map((r) => ({
            kind: "break",
            name: r.name,
            ref: r.ref,
            group: r.group,
            values: r.values,
          })),
          ...t.printed.map((r) => ({
            kind: "printed_total",
            name: r.label,
            ref: null,
            group: null,
            values: r.values,
          })),
        ];
        for (const l of lines)
          for (const [i, c] of t.columns.entries()) {
            const cell = l.values[i];
            if (cell === undefined) continue;
            const value = typeof cell === "number" ? cell : null;
            yield out.row({
              place: p,
              scope: "state_tax",
              measure: l.kind === "break" ? "forgone_revenue" : "printed_total",
              label: l.name,
              year: endYear(c.label, null),
              yearLabel: c.label,
              value,
              missing: typeof cell === "number" ? null : CELL_MISSING[cell],
              unit: "usd",
              status: c.forecast ? "forecast" : "final",
              extra: {
                ...tx,
                row_kind: l.kind,
                ref: l.ref,
                break_name: l.kind === "break" ? l.name : null,
                break_group: l.group,
                column_key: c.key,
              },
            });
          }
      }
      const forecastYears = new Set(
        f.tables.flatMap((t) =>
          t.columns.filter((c) => c.forecast).map((c) => endYear(c.label, null)),
        ),
      );
      for (const s of f.statedTotals)
        yield out.row({
          place: p,
          scope: "state_tax",
          measure: "stated_total",
          label: s.label,
          year: endYear(s.label, null),
          yearLabel: s.label,
          value: s.amount,
          unit: "usd",
          status: forecastYears.has(endYear(s.label, null)) ? "forecast" : "final",
          extra: { ...rx, row_kind: "stated_total", quote: s.quote },
        });
    }
  },
};
