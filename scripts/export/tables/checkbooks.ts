// Checkbooks: what each government paid, from its own payment records. The year's totals by
// agency, category and month (checkbooks); every organization it paid, by year (checkbook_payees);
// who each agency paid, for the latest years (checkbook_payer_payee); and the grant payments by
// code, agency and payee (checkbook_grant_payments). Payees are organizations only: payments to
// people are one line a year ("individuals"), and names not confirmed as organizations are held.
import { validateCheckbookGrants } from "../../../schema/checkbook-grants.ts";
import { validatePayeeLedger } from "../../../schema/checkbook-payees.ts";
import {
  CHECKBOOK_CATEGORY_LABELS,
  INDIVIDUALS_LABEL,
  validateCheckbookFile,
  type CheckbookFile,
} from "../../../schema/checkbook.ts";
import { int, text } from "../columns.ts";
import type { Context } from "../context.ts";
import {
  FileRows,
  fiscalLabel,
  fiscalPeriod,
  monthEnd,
  monthWords,
  type Extractor,
  type Fact,
} from "../emit.ts";
import { cap, inYear, statusWords, usd, val, who } from "../facts.ts";

const SCOPE = (id: string) => (id.length === 2 ? "state_government" : "city_government");

/** A checkbook year's place in time: a year still running is "so far", as of its receipt's day. */
function yearBase(
  ctx: Context,
  f: CheckbookFile,
  y: CheckbookFile["years"][number],
): Omit<Fact, "measure" | "value" | "unit"> {
  const p = ctx.place(f.placeId);
  const retrieved = ctx.sources.get(y.receipts.total.sourceId)?.retrieved ?? null;
  return {
    place: p,
    scope: SCOPE(f.placeId),
    year: y.fiscalYear,
    yearLabel: y.label,
    ...fiscalPeriod(y.fiscalYear, f.fiscalYearStartMonth),
    status: y.complete ? "final" : "so_far",
    asOf: y.complete ? null : retrieved,
    precision: y.precision === 1 ? null : y.precision,
    sourceId: y.receipts.total.sourceId,
  };
}

/** Checkbook files by place id, read once for the tables that need their receipts. */
const checkbookCache = new Map<string, CheckbookFile | null>();
function checkbookOf(ctx: Context, placeId: string): CheckbookFile | null {
  if (!checkbookCache.has(placeId)) {
    const file = `data/checkbooks/${placeId}.json`;
    checkbookCache.set(placeId, ctx.exists(file) ? ctx.read(file, validateCheckbookFile) : null);
  }
  return checkbookCache.get(placeId) ?? null;
}

export const checkbooks: Extractor = {
  def: {
    name: "checkbooks",
    title: "Checkbooks (payments), totals",
    description:
      "What each government paid from its own payment records (its checkbook), by fiscal year: the year's total and number of payments, by agency, by the site's 14 categories (with the source's own categories inside each), by month, the one line for payments to people, bulk lines without a payee, and what the names log held back. A year still running is so far. A checkbook counts payments, including transfers between the government's own accounts in some places: it is not the same measure as Census spending.",
    method: "docs/checkbooks-method.md",
    extra: [
      text(
        "breakdown",
        "total, payment_count, agency, category, state_category, month, payees_line or redactions.",
      ),
      text(
        "item_id",
        "The agency id, category key, the source's own category code, or the month (YYYY-MM).",
      ),
      text("item_name", "The agency, category or line name."),
      text("parent_category", "For a state_category row: the site's category it is counted in."),
      text(
        "mapping_rule",
        "For a state_category row: the rule that put the source's code in its category.",
      ),
      int("payment_count", "For an agency row: how many payments, where the source has a count."),
      int("payees", "For a payees line or redaction row: how many payees it holds."),
      text("basis", "What the checkbook counts, in the government's terms."),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total") return null;
    return `${cap(who(r))} paid out ${usd(val(r))} through its checkbook ${inYear(r)}${statusWords(r)}, by its own payment records.`;
  },
  *rows(ctx) {
    for (const file of ctx.files("data/checkbooks", /^\d+\.json$/)) {
      const f = ctx.read(file, validateCheckbookFile);
      checkbookCache.set(f.placeId, f);
      const ids = f.years.flatMap((y) =>
        Object.values(y.receipts).flatMap((r) => (r === undefined ? [] : [r.sourceId])),
      );
      const out = new FileRows(ctx, "checkbooks", file, [
        ...ids,
        ...f.reconciliation.map((r) => r.sourceId),
      ]);
      for (const y of f.years) {
        const base = yearBase(ctx, f, y);
        const x = { basis: f.basis };
        yield out.row({
          ...base,
          measure: "total",
          label: "Total paid",
          value: y.total,
          unit: "usd",
          extra: { ...x, breakdown: "total" },
        });
        if (y.paymentCount !== null)
          yield out.row({
            ...base,
            precision: null,
            measure: "paymentCount",
            label: "Payments",
            value: y.paymentCount,
            unit: "count",
            extra: { ...x, breakdown: "payment_count" },
          });
        for (const a of y.byAgency)
          yield out.row({
            ...base,
            measure: "byAgency",
            label: a.name,
            value: a.amount,
            unit: "usd",
            sourceId: y.receipts.byAgency.sourceId,
            extra: {
              ...x,
              breakdown: "agency",
              item_id: a.id,
              item_name: a.name,
              payment_count: a.paymentCount,
            },
          });
        if (Array.isArray(y.byCategory)) {
          const sid = y.receipts.byCategory?.sourceId ?? y.receipts.total.sourceId;
          for (const c of y.byCategory) {
            yield out.row({
              ...base,
              measure: "byCategory",
              label: CHECKBOOK_CATEGORY_LABELS[c.category],
              value: c.amount,
              unit: "usd",
              sourceId: sid,
              extra: {
                ...x,
                breakdown: "category",
                item_id: c.category,
                item_name: CHECKBOOK_CATEGORY_LABELS[c.category],
              },
            });
            for (const s of c.stateCategories)
              yield out.row({
                ...base,
                measure: "byCategory.stateCategory",
                label: s.name,
                value: s.amount,
                unit: "usd",
                sourceId: sid,
                extra: {
                  ...x,
                  breakdown: "state_category",
                  item_id: s.code,
                  item_name: s.name,
                  parent_category: c.category,
                  mapping_rule: s.rule,
                },
              });
          }
        }
        if ("rows" in y.payees) {
          const sid = y.receipts.payees?.sourceId ?? y.receipts.total.sourceId;
          const pl = { ...x, breakdown: "payees_line" };
          yield out.row({
            ...base,
            measure: "payees.individuals",
            label: INDIVIDUALS_LABEL,
            value: y.payees.individuals.amount,
            unit: "usd",
            sourceId: sid,
            extra: { ...pl, item_name: INDIVIDUALS_LABEL, payees: y.payees.individuals.payees },
          });
          yield out.row({
            ...base,
            measure: "payees.notItemized",
            label: "Not itemized by payee",
            value: y.payees.notItemized.amount,
            unit: "usd",
            sourceId: sid,
            extra: { ...pl, item_name: y.payees.notItemized.labels.join("; ") || "Not itemized" },
          });
          yield out.row({
            ...base,
            measure: "payees.other",
            label: "Other payees (below the source's threshold, and rounding)",
            value: y.payees.other,
            unit: "usd",
            sourceId: sid,
            extra: pl,
          });
        }
        if (y.monthly.kind === "value") {
          const sid = y.receipts.monthly?.sourceId ?? y.receipts.total.sourceId;
          for (const m of y.monthly.months)
            yield out.row({
              ...base,
              measure: "byMonth",
              label: monthWords(m.month),
              start: `${m.month}-01`,
              end: monthEnd(m.month),
              value: m.amount,
              unit: "usd",
              sourceId: sid,
              extra: { ...x, breakdown: "month", item_id: m.month },
            });
        }
      }
      for (const ry of f.redactionLog.years) {
        const y = f.years.find((v) => v.fiscalYear === ry.fiscalYear);
        if (y === undefined) continue;
        const base = yearBase(ctx, f, y);
        for (const b of ry.byReason) {
          const sid = y.receipts.payees?.sourceId ?? y.receipts.total.sourceId;
          yield out.row({
            ...base,
            measure: `redactions.${b.reason}`,
            label: `Names held back: ${b.reason.replace(/_/g, " ")}`,
            value: b.amount,
            unit: "usd",
            sourceId: sid,
            extra: { basis: f.basis, breakdown: "redactions", item_id: b.reason, payees: b.payees },
          });
        }
      }
    }
  },
};

/** The receipt behind a checkbook year's payees, or its total's. */
function payeeSource(cb: CheckbookFile | null, year: number, fallback: string): string {
  const y = cb?.years.find((v) => v.fiscalYear === year);
  return y?.receipts.payees?.sourceId ?? y?.receipts.total.sourceId ?? fallback;
}

const KIND = { o: "organization", g: "government" } as const;

export const checkbookPayees: Extractor = {
  def: {
    name: "checkbook_payees",
    title: "Checkbooks: every organization paid, by year",
    description:
      "Each place's payee ledger: every organization (or government) its checkbook paid, with the amount in each fiscal year it was paid (rows with no payment in a year are left out), plus each year's lines that aren't one payee: payments to people (one line, never named), bulk lines without a payee, names held back as not confirmed organizations, organizations under the place's listing threshold, and the rest. A payee's rows add up with the lines to the checkbook total.",
    method: "docs/checkbooks-method.md",
    extra: [
      text("line", "payee, individuals, not_itemized, held, below_threshold or other."),
      text(
        "payee_name",
        "The organization's name, as the site shows it (organizations and governments only).",
      ),
      text("payee_kind", "organization or government."),
      text("other_spellings", "The source's other spellings of the name, separated by ' | '."),
      int("payees", "For a line: how many payees it holds, where known."),
      int(
        "threshold_usd",
        "The place's listing threshold: payees under it in every year are in below_threshold.",
      ),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/checkbooks/payees", /^\d+\.json$/)) {
      const f = ctx.read(file, validatePayeeLedger);
      const cb = checkbookOf(ctx, f.placeId);
      const ids = f.years.map((y) => payeeSource(cb, y.fiscalYear, ""));
      if (ids.some((id) => id === ""))
        throw new Error(`export: ${file} has a year its checkbook doesn't`);
      const out = new FileRows(ctx, "checkbook_payees", file, ids);
      const p = ctx.place(f.placeId);
      const bases = f.years.map((y): Omit<Fact, "measure" | "value" | "unit"> => {
        const cy = cb?.years.find((v) => v.fiscalYear === y.fiscalYear);
        const retrieved =
          cy === undefined
            ? null
            : (ctx.sources.get(cy.receipts.total.sourceId)?.retrieved ?? null);
        return {
          place: p,
          scope: SCOPE(f.placeId),
          year: y.fiscalYear,
          yearLabel: y.label,
          ...fiscalPeriod(y.fiscalYear, f.fiscalYearStartMonth),
          status: y.complete ? "final" : "so_far",
          asOf: y.complete ? null : retrieved,
          precision: y.precision === 1 ? null : y.precision,
          sourceId: payeeSource(cb, y.fiscalYear, ""),
        };
      });
      const threshold = { threshold_usd: f.threshold.dollars };
      for (const [name, kind, amounts, ...spellings] of f.payees)
        for (const [i, amount] of amounts.entries()) {
          if (amount === 0) continue;
          const base = bases[i];
          if (base === undefined) continue;
          yield out.row({
            ...base,
            measure: "paid",
            label: name,
            value: amount,
            unit: "usd",
            extra: {
              ...threshold,
              line: "payee",
              payee_name: name,
              payee_kind: KIND[kind],
              other_spellings: spellings.join(" | ") || null,
            },
          });
        }
      for (const [i, y] of f.years.entries()) {
        const base = bases[i];
        if (base === undefined) continue;
        const line = (l: string, label: string, v: number, payees: number | null) =>
          out.row({
            ...base,
            measure: `line.${l}`,
            label,
            value: v,
            unit: "usd",
            extra: { ...threshold, line: l, payees },
          });
        yield line("individuals", INDIVIDUALS_LABEL, y.individuals, y.individualsPayees);
        yield line("not_itemized", "Not itemized by payee", y.notItemized, null);
        yield line(
          "held",
          "Names held back (not confirmed as organizations)",
          y.held,
          y.heldPayees,
        );
        yield line(
          "below_threshold",
          "Organizations under the listing threshold",
          y.below,
          y.belowPayees,
        );
        yield line("other", "Not listed by payee in the source, and rounding", y.other, null);
      }
    }
  },
};

export const checkbookPayerPayee: Extractor = {
  def: {
    name: "checkbook_payer_payee",
    title: "Checkbooks: who each agency paid",
    description:
      "Agency × payee × fiscal year, for each place's latest three checkbook years: what each paying agency paid each organization, plus each agency's lines that aren't one payee (payments to people, not itemized, held back, other). An agency's total here is what the rows naming it hold, not always its checkbook total.",
    method: "docs/checkbooks-method.md",
    extra: [
      text("agency_id", "The paying agency's id (its row in the checkbooks table)."),
      text("agency_name", "The paying agency."),
      text("line", "payee, individuals, not_itemized, held or other."),
      text("payee_name", "The organization paid."),
      text("payee_kind", "organization or government."),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/checkbooks/payees", /^\d+\.json$/)) {
      const f = ctx.read(file, validatePayeeLedger);
      if (f.agencies.length === 0) continue;
      const cb = checkbookOf(ctx, f.placeId);
      const out = new FileRows(
        ctx,
        "checkbook_payer_payee",
        file,
        f.agencyYears.map((y) => payeeSource(cb, y, "")),
      );
      const p = ctx.place(f.placeId);
      const ledgerYears = new Map(f.years.map((y) => [y.fiscalYear, y]));
      for (const a of f.agencies)
        for (const y of a.years) {
          const ly = ledgerYears.get(y.fiscalYear);
          const base = {
            place: p,
            scope: SCOPE(f.placeId),
            year: y.fiscalYear,
            yearLabel: ly?.label ?? fiscalLabel(y.fiscalYear, f.fiscalYearStartMonth),
            ...fiscalPeriod(y.fiscalYear, f.fiscalYearStartMonth),
            status: ly?.complete === false ? ("so_far" as const) : ("final" as const),
            asOf:
              ly?.complete === false
                ? (ctx.sources.get(payeeSource(cb, y.fiscalYear, ""))?.retrieved ?? null)
                : null,
            precision: ly === undefined || ly.precision === 1 ? null : ly.precision,
            sourceId: payeeSource(cb, y.fiscalYear, ""),
            unit: "usd" as const,
          };
          const ax = { agency_id: a.id, agency_name: a.name };
          for (const [i, amount] of y.payees) {
            const payee = f.payees[i];
            if (payee === undefined) throw new Error(`export: ${file}: payee ${i}`);
            yield out.row({
              ...base,
              measure: "paid",
              label: payee[0],
              value: amount,
              extra: { ...ax, line: "payee", payee_name: payee[0], payee_kind: KIND[payee[1]] },
            });
          }
          for (const [l, v, label] of [
            ["individuals", y.individuals, INDIVIDUALS_LABEL],
            ["not_itemized", y.notItemized, "Not itemized by payee"],
            ["held", y.held, "Names held back"],
            ["other", y.other, "Other payees and rounding"],
          ] as const)
            yield out.row({
              ...base,
              measure: `line.${l}`,
              label,
              value: v,
              extra: { ...ax, line: l },
            });
        }
    }
  },
};

export const checkbookGrantPayments: Extractor = {
  def: {
    name: "checkbook_grant_payments",
    title: "Checkbooks: grant payments by code, agency and payee",
    description:
      "The checkbook rows each place's run mapped to Grants to organizations, by the source's own spending code, the paying agency and the payee, for every year assembled: the input to the grants table's checkbook feeder, which keeps only the codes the source names as grants. A payee is named only when the payee ledger lists it (an organization); every other payee, people among them, is one unnamed line per code and agency.",
    method: "docs/grants-method.md",
    extra: [
      text("code", "The source's own spending code."),
      text("code_name", "The source's name for the code."),
      text("mapping_rule", "The rule that mapped the code to the category."),
      text("agency_name", "The paying agency."),
      text(
        "payee_name",
        "The organization paid; null when not named (people and unconfirmed names).",
      ),
      text("payee_kind", "organization or government; null when not named."),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/checkbooks/grants", /^\d+\.json$/)) {
      const f = ctx.read(file, validateCheckbookGrants);
      const cb = checkbookOf(ctx, f.placeId);
      const total = (y: number) =>
        cb?.years.find((v) => v.fiscalYear === y)?.receipts.byCategory?.sourceId ??
        payeeSource(cb, y, "");
      const out = new FileRows(
        ctx,
        "checkbook_grant_payments",
        file,
        f.years.map((y) => total(y.fiscalYear)),
      );
      const p = ctx.place(f.placeId);
      const start = cb?.fiscalYearStartMonth ?? 7;
      for (const y of f.years) {
        const base = {
          place: p,
          scope: SCOPE(f.placeId),
          year: y.fiscalYear,
          yearLabel: y.label,
          ...fiscalPeriod(y.fiscalYear, start),
          status: y.complete ? ("final" as const) : ("so_far" as const),
          asOf: y.complete ? null : (ctx.sources.get(total(y.fiscalYear))?.retrieved ?? null),
          sourceId: total(y.fiscalYear),
          unit: "usd" as const,
        };
        for (const [c, a, pi, amount] of y.rows) {
          const code = y.codes[c];
          const payee = pi >= 0 ? f.payees[pi] : undefined;
          yield out.row({
            ...base,
            measure: "paid",
            label: code?.[1] ?? null,
            value: amount,
            extra: {
              code: code?.[0] ?? null,
              code_name: code?.[1] ?? null,
              mapping_rule: code?.[2] ?? null,
              agency_name: y.agencies[a] ?? null,
              payee_name: payee?.[0] ?? null,
              payee_kind: payee === undefined ? null : KIND[payee[1]],
            },
          });
        }
      }
    }
  },
};
