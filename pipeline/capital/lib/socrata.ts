// A capital dataset on a Socrata portal: its lines summed by period, agency and project on the
// publisher's server, and the server's own sums by period, which the lines must equal to the cent.
// Each place says which columns are which and how a period is named (pipeline/capital/<place>/).
import type { CapitalDataset, CapitalPeriod } from "../../../schema/capital.ts";
import type { Source } from "../../../schema/types.ts";
import { checkTotal, periodOf, type CapitalLine } from "./aggregate.ts";
import { sodaMetadata, sodaQuery } from "../../lib/soda.ts";
import { sourceOf } from "../../lib/receipts.ts";
import { toCents } from "../../lib/money.ts";
import { type PlaceContext } from "../../lib/place-layer.ts";
import { entryOf } from "../../../shared/must.ts";

export interface SodaCapital {
  folder: string;
  host: string;
  dataset: string;
  /** SoQL expressions. `period` names the period a row is in. */
  period: string;
  agency: string;
  code: string | null;
  name: string;
  amount: string;
  second: string | null;
  where: string;
  /** The periods kept, in order, with their words; a row in no listed period is left out. */
  periods: (
    keys: readonly string[],
    asOf: string,
  ) => { key: string; year: number; label: string; planned: boolean }[];
  words: Omit<
    CapitalDataset,
    "periods" | "asOf" | "sourceIds" | "checks" | "notes" | "secondLabel" | "secondDefinition"
  > & {
    secondLabel: string | null;
    secondDefinition: string | null;
    notes: string[];
    terms: string;
    publisherShort: string;
  };
}

export async function sodaCapital(
  ctx: PlaceContext,
  s: SodaCapital,
): Promise<{ dataset: CapitalDataset; sources: Source[] }> {
  const meta = await sodaMetadata(ctx, s.folder, s.host, s.dataset);
  const second = s.second === null ? "" : `, sum(${s.second}) AS second`;
  const code = s.code === null ? "" : `, ${s.code} AS code`;
  const group = [s.period, s.agency, s.name, ...(s.code === null ? [] : [s.code])].join(", ");
  const lines = await sodaQuery(
    ctx,
    s.folder,
    "lines",
    s.host,
    s.dataset,
    `SELECT ${s.period} AS period, ${s.agency} AS agency, ${s.name} AS name${code}, sum(${s.amount}) AS amount${second} WHERE ${s.where} GROUP BY ${group} ORDER BY ${group} LIMIT 200000`,
    `${s.words.name}: lines by period, agency and project`,
  );
  const totals = await sodaQuery(
    ctx,
    s.folder,
    "totals",
    s.host,
    s.dataset,
    `SELECT ${s.period} AS period, sum(${s.amount}) AS amount${second} WHERE ${s.where} GROUP BY ${s.period} ORDER BY ${s.period} LIMIT 1000`,
    `${s.words.name}: the publisher's sums by period`,
  );
  const byPeriod = new Map<string, CapitalLine[]>();
  for (const r of lines.rows) {
    const key = r.period ?? "";
    const list = byPeriod.get(key) ?? [];
    list.push({
      agency: r.agency ?? "",
      code: s.code === null ? null : (r.code ?? null),
      name: r.name ?? "",
      cents: toCents(r.amount),
      second: s.second === null ? null : toCents(r.second),
    });
    byPeriod.set(key, list);
  }
  const wanted = s.periods([...byPeriod.keys()].sort(), meta.asOf);
  const server = new Map<string, number>();
  const periods: CapitalPeriod[] = wanted.map((p) => {
    const ls = byPeriod.get(p.key);
    if (ls === undefined) throw new Error(`${s.words.name}: no rows for ${p.key}`);
    const t = totals.rows.find((x) => (x.period ?? "") === p.key);
    if (t === undefined) throw new Error(`${s.words.name}: no server total for ${p.key}`);
    checkTotal(`${s.words.name} ${p.key}`, ls, toCents(t.amount));
    server.set(p.label, Math.round(toCents(t.amount) / 100));
    if (s.second !== null)
      checkTotal(
        `${s.words.name} ${p.key} (second)`,
        ls.map((l) => ({ ...l, cents: l.second ?? 0 })),
        toCents(t.second),
      );
    return periodOf(p, ls, s.second !== null);
  });
  const left = [...byPeriod.keys()].filter((k) => !wanted.some((p) => p.key === k));
  const { terms, publisherShort, notes, ...words } = s.words;
  const id = `capital-${s.folder}-${s.dataset}`;
  const dataset: CapitalDataset = {
    ...words,
    asOf: meta.asOf,
    periods,
    // The lines equal the server's sums to the cent (above); in whole dollars, each project is
    // rounded once, so the file's total may differ from the server's by half a dollar a project.
    checks: periods.map((p) => ({
      what: `${p.label}: the lines against the portal's own sum`,
      printed: entryOf(server, p.label),
      extracted: p.total,
      tolerance: p.count,
      differs: null,
    })),
    sourceIds: [id],
    notes:
      left.length === 0
        ? notes
        : [...notes, `Not shown: earlier years in the dataset (${left[0]} to ${left.at(-1)}).`],
  };
  const sources = [
    sourceOf(
      id,
      {
        publisher: publisherShort,
        dataset: `${s.words.name} (${s.host.replace(/^https:\/\//, "")}, dataset ${s.dataset}, data updated ${meta.asOf}): summed on the portal's server: ${decodeURIComponent(new URL(lines.url).search.slice(8))}`,
        url: lines.url,
        coversYear: Math.max(...periods.map((p) => p.year)),
        terms,
      },
      lines.entry,
    ),
  ];
  return { dataset, sources };
}
