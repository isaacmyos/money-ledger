// Grants a state or city gave, from three feeders kept apart because they count different things:
// its checkbook's grant codes (grants_checkbook), the federal subawards it reported passing on
// (grants_subawards), and its own grant portals (grants_portals).
import { validateGrantsFile, type GrantRecipients } from "../../../schema/grants.ts";
import { firstOf } from "../../../shared/must.ts";
import { bool, int, text, type Row } from "../columns.ts";
import type { Context } from "../context.ts";
import { FileRows, fiscalLabel, fiscalPeriod, type Extractor, type Fact } from "../emit.ts";
import { cap, inYear, statusWords, usd, val, who, yearPhrase } from "../facts.ts";

const RECIPIENT_EXTRA = [
  text(
    "breakdown",
    "total, recipient, recipients_other_named, recipients_not_named, agency, agency_other, category_total, checkbook_total.",
  ),
  text(
    "recipient_name",
    "The organization or government that received the grant (never a person).",
  ),
  text("recipient_kind", "organization or government."),
  text("agency_name", "The agency that gave the grant."),
];

function* recipientRows(
  out: FileRows,
  base: Omit<Fact, "measure" | "value" | "unit">,
  r: GrantRecipients,
  extra: Record<string, string | number | boolean | null>,
): Generator<Row> {
  for (const x of r.rows)
    yield out.row({
      ...base,
      measure: "recipient",
      label: x.name,
      value: x.amount,
      unit: "usd",
      extra: {
        ...extra,
        breakdown: "recipient",
        recipient_name: x.name,
        recipient_kind: x.kind === "o" ? "organization" : "government",
      },
    });
  yield out.row({
    ...base,
    measure: "recipients.otherNamed",
    label: "Other named recipients",
    value: r.otherNamed,
    unit: "usd",
    extra: { ...extra, breakdown: "recipients_other_named" },
  });
  yield out.row({
    ...base,
    measure: "recipients.notNamed",
    label: "Recipients not named (people and names not confirmed as organizations)",
    value: r.notNamed,
    unit: "usd",
    extra: { ...extra, breakdown: "recipients_not_named" },
  });
}

const scopeOf = (kind: string) => (kind === "state" ? "state_government" : "city_government");

function grantFiles(ctx: Context) {
  return ctx
    .files("data/grants", /^\d+\.json$/)
    .map((file) => ({ file, f: ctx.read(file, validateGrantsFile) }));
}

export const grantsCheckbook: Extractor = {
  def: {
    name: "grants_checkbook",
    title: "Grants: from the checkbook",
    description:
      "Grants a government paid, from its checkbook: only the spending codes the source itself names as grants, by fiscal year, with the 25 largest recipients and 15 largest agencies, and the checkbook's Grants to organizations category and total beside them for scale. A year still running is so far.",
    method: "docs/grants-method.md",
    extra: [
      ...RECIPIENT_EXTRA,
      text("codes_included", "The source's codes counted as grants, separated by semicolons."),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total") return null;
    return `${cap(who(r))} paid ${usd(val(r))} in grants ${inYear(r)}${statusWords(r)}, counting the checkbook codes its source names as grants.`;
  },
  *rows(ctx) {
    for (const { file, f } of grantFiles(ctx)) {
      const c = f.checkbook;
      if (c?.status !== "built") continue;
      // These rows are the checkbook's grant rows, totaled: they carry that file's license.
      const out = new FileRows(
        ctx,
        "grants_checkbook",
        file,
        c.sourceIds,
        `data/checkbooks/grants/${f.placeId}.json`,
      );
      const p = ctx.place(f.placeId);
      const start = ctx.place(f.placeId).fyStart ?? 7;
      const codes = c.codes
        .filter((x) => x.included)
        .map((x) => x.code)
        .join(";");
      for (const y of c.years) {
        const base = {
          place: p,
          scope: scopeOf(f.kind),
          year: y.fiscalYear,
          yearLabel: y.label,
          ...fiscalPeriod(y.fiscalYear, start),
          status: y.complete ? ("final" as const) : ("so_far" as const),
          asOf: y.complete ? null : (ctx.sources.get(firstOf(c.sourceIds))?.retrieved ?? null),
        };
        const x = { codes_included: codes };
        yield out.row({
          ...base,
          measure: "total",
          label: "Grants paid",
          value: y.total,
          unit: "usd",
          extra: { ...x, breakdown: "total" },
        });
        yield out.row({
          ...base,
          measure: "categoryTotal",
          label: "The checkbook's Grants to organizations category",
          value: y.categoryTotal,
          unit: "usd",
          extra: { ...x, breakdown: "category_total" },
        });
        yield out.row({
          ...base,
          measure: "checkbookTotal",
          label: "The checkbook's total",
          value: y.checkbookTotal,
          unit: "usd",
          extra: { ...x, breakdown: "checkbook_total" },
        });
        if (y.recipients !== null) yield* recipientRows(out, base, y.recipients, x);
        if (y.byAgency !== null) {
          for (const a of y.byAgency.rows)
            yield out.row({
              ...base,
              measure: "agency",
              label: a.name,
              value: a.amount,
              unit: "usd",
              extra: { ...x, breakdown: "agency", agency_name: a.name },
            });
          yield out.row({
            ...base,
            measure: "agencies.other",
            label: "Other agencies",
            value: y.byAgency.other,
            unit: "usd",
            extra: { ...x, breakdown: "agency_other" },
          });
        }
      }
    }
  },
};

export const grantsSubawards: Extractor = {
  def: {
    name: "grants_subawards",
    title: "Grants: federal subawards passed on",
    description:
      "Federal subawards a state or city government reported making from its own federal awards (FFATA subaward reports on USAspending), by federal fiscal year, with the 25 largest recipients. A year not yet settled is still being reported (in_progress). Subawards are federal money passed through, not the government's own grants.",
    method: "docs/grants-method.md",
    extra: [
      ...RECIPIENT_EXTRA,
      int("subawards", "Subawards counted in the year, where known."),
      text("prime", "The prime recipient: the state or city government."),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total") return null;
    return `${cap(who(r))} reported passing on ${usd(val(r))} of its federal awards as subawards ${inYear(r)}${statusWords(r)}.`;
  },
  *rows(ctx) {
    for (const { file, f } of grantFiles(ctx)) {
      const s = f.subawards;
      if (s === null) continue;
      const out = new FileRows(ctx, "grants_subawards", file, s.sourceIds);
      const p = ctx.place(f.placeId);
      const retrieved = ctx.sources.get(firstOf(s.sourceIds))?.retrieved ?? null;
      for (const y of s.years) {
        const base = {
          place: p,
          scope: scopeOf(f.kind),
          year: y.fiscalYear,
          yearLabel: fiscalLabel(y.fiscalYear, 10),
          ...fiscalPeriod(y.fiscalYear, 10),
          status: y.settled ? ("final" as const) : ("in_progress" as const),
          asOf: y.settled ? null : retrieved,
        };
        const x = { prime: s.prime, subawards: y.count };
        yield out.row({
          ...base,
          measure: "total",
          label: "Subawards",
          value: y.total,
          unit: "usd",
          extra: { ...x, breakdown: "total" },
        });
        yield* recipientRows(out, base, y.recipients, x);
      }
    }
  },
};

export const grantsPortals: Extractor = {
  def: {
    name: "grants_portals",
    title: "Grants: the government's own grant portals",
    description:
      "Grants listed on a government's own grant portal or dataset, by the portal's own year (its label says which: award year, fiscal year, round), with the number of grants and the 25 largest recipients. Each portal counts what it lists: never add portals together or to the checkbook.",
    method: "docs/grants-method.md",
    extra: [
      ...RECIPIENT_EXTRA,
      text("portal_id", "The portal's id."),
      text("portal_name", "The portal or dataset."),
      text("portal_publisher", "Who publishes it."),
      text("portal_url", "Its address."),
      text("portal_coverage", "What it covers, in words."),
      int("grants", "Grants listed in the year."),
      bool(
        "sort_key_is_year",
        "The row's fiscal_year is the portal's sort key: a year, read with year_label.",
      ),
    ],
  },
  fact(r) {
    if (r.value === null || r.breakdown !== "total") return null;
    return `${String(r.portal_name)}, published by ${String(r.portal_publisher)}, lists ${usd(val(r))} of grants for ${yearPhrase(String(r.year_label))}.`;
  },
  *rows(ctx) {
    for (const { file, f } of grantFiles(ctx))
      for (const portal of f.portals) {
        const out = new FileRows(ctx, "grants_portals", file, portal.sourceIds);
        const p = ctx.place(f.placeId);
        for (const y of portal.years) {
          const base = {
            place: p,
            scope: scopeOf(f.kind),
            year: y.sortKey,
            yearLabel: y.label,
            status: "final" as const,
          };
          const x = {
            portal_id: portal.id,
            portal_name: portal.name,
            portal_publisher: portal.publisher,
            portal_url: portal.url,
            portal_coverage: portal.coverage,
            grants: y.count,
            sort_key_is_year: true,
          };
          yield out.row({
            ...base,
            measure: "total",
            label: "Grants listed",
            value: y.total,
            unit: "usd",
            extra: { ...x, breakdown: "total" },
          });
          yield* recipientRows(out, base, y.recipients, x);
        }
      }
  },
};
