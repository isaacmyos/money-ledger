// facts.jsonl: one plain-English sentence per headline figure, in the site's words (its money and
// date formats, its names for governments), with the row's fields and its citation. A sentence
// states one figure from one row: never a sum across datasets, scopes or years.
import { cityGovernment, possessiveName } from "../../site/pages/names.ts";
import { count as countWords, date, money, percent } from "../../site/ui/format.ts";
import type { Cell, Row } from "./columns.ts";
import type { Context } from "./context.ts";
import { plain } from "./emit.ts";

/** "$60.7 billion", plain spaces. */
export const usd = (n: number): string => plain(money(n, { words: true }));
/** "1,234". */
export const num = (n: number): string => plain(countWords(n));
/** "3.1%" from a fraction. */
export const pct = (f: number): string => plain(percent(f));
/** "December 11, 2026". */
export const day = (iso: string): string => plain(date(iso));

const str = (c: Cell | undefined): string => (c === null || c === undefined ? "" : String(c));
export const val = (r: Row): number => Number(r.value);

/** A city's government, by its own name where it has one ("the City and County of Denver"). */
const cityWho = (id: string, name: string): string =>
  cityGovernment({
    place: {
      id,
      name,
      kind: "city",
      stateId: null,
      slug: "",
      population: {},
      fiscalYear: { startMonth: 1, endMonth: 12 },
    },
  }).who;

/** The government a row is about, as a sentence names it. */
export function who(r: Row): string {
  const name = str(r.place_name);
  const id = str(r.place_id);
  switch (r.scope) {
    case "federal":
      return "the federal government";
    case "state_government":
      return `${possessiveName(name)} state government`;
    case "state_and_local":
      return `${possessiveName(name)} state and local governments together`;
    case "city_government":
      return cityWho(id, name);
    default:
      return r.place_kind === "state"
        ? `${possessiveName(name)} state government`
        : r.place_kind === "city"
          ? cityWho(id, name)
          : r.place_kind === "federal"
            ? "the federal government"
            : name;
  }
}

/** First letter upper case. */
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A year label inside a sentence: "City fiscal year 2023" reads "city fiscal year 2023". */
export function yearPhrase(label: string): string {
  return /^(State|City|Fiscal|Calendar|Federal|School|Active|Audit|Census) /.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;
}

/** "in fiscal 2024 (July 2023 to June 2024)", from the row's year label. */
export function inYear(r: Row): string {
  const label = str(r.year_label);
  const m = /^(fiscal \d{4}), (.+)$/.exec(label);
  if (m !== null) return `in ${m[1]} (${m[2]})`;
  return label === "" ? `in ${str(r.fiscal_year)}` : `in ${yearPhrase(label)}`;
}

/** "fiscal 2024" alone. */
export function yearShort(r: Row): string {
  const m = /^(fiscal \d{4})/.exec(str(r.year_label));
  return m?.[1] ?? str(r.fiscal_year);
}

export interface FactLine {
  text: string;
  place_id: Cell;
  place_name: Cell;
  place_kind: Cell;
  state_id: Cell;
  dataset: Cell;
  measure: Cell;
  scope: Cell;
  fiscal_year: Cell;
  year_label: Cell;
  period_start: Cell;
  period_end: Cell;
  as_of: Cell;
  status: Cell;
  value: Cell;
  unit: Cell;
  amount_usd: Cell;
  license: Cell;
  license_class: Cell;
  data_file: Cell;
  source: {
    id: string;
    publisher: string;
    title: string;
    url: string;
    page: string | null;
    retrieved: string | null;
    source_updated: string | null;
    source_updated_basis: string | null;
    terms: string;
  };
}

/** A sentence and its row, with the row's citation. */
export function factLine(ctx: Context, text: string, r: Row): FactLine {
  const id = str(r.source_id);
  const s = ctx.sources.get(id);
  if (s === undefined) throw new Error(`export: fact cites unknown source ${id}`);
  const t = plain(text);
  if (/\d{4}-\d{2}-\d{2}/.test(t)) throw new Error(`export: a fact's date isn't in words: ${t}`);
  return {
    text: t,
    place_id: r.place_id ?? null,
    place_name: r.place_name ?? null,
    place_kind: r.place_kind ?? null,
    state_id: r.state_id ?? null,
    dataset: r.dataset ?? null,
    measure: r.measure ?? null,
    scope: r.scope ?? null,
    fiscal_year: r.fiscal_year ?? null,
    year_label: r.year_label ?? null,
    period_start: r.period_start ?? null,
    period_end: r.period_end ?? null,
    as_of: r.as_of ?? null,
    status: r.status ?? null,
    value: r.value ?? null,
    unit: r.unit ?? null,
    amount_usd: r.amount_usd ?? null,
    license: r.license ?? null,
    license_class: r.license_class ?? null,
    data_file: r.data_file ?? null,
    source: {
      id,
      publisher: s.publisher,
      title: s.title,
      url: s.url,
      page: s.page,
      retrieved: s.retrieved,
      source_updated: s.source_updated,
      source_updated_basis: s.source_updated_basis,
      terms: s.terms,
    },
  };
}

/** What a so-far or in-progress figure adds to its sentence. */
export function statusWords(r: Row): string {
  const asOf = str(r.as_of);
  if (r.status === "so_far") return asOf === "" ? " so far" : ` through ${day(asOf)}`;
  if (r.status === "in_progress")
    return asOf === ""
      ? ", a figure still being reported"
      : `, as reported by ${day(asOf)} (still being reported)`;
  return "";
}
