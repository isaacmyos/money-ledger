// A state's cities on this site, with spending per resident: its Cities tab, or a page under its
// Local tab when it has one.
import { card, pageHead, stack } from "../ui/components/kit.ts";
import { sortTable } from "../ui/components/sort-table.ts";
import { figure } from "../ui/figure.ts";
import { fiscalYear, show, showPerPerson } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { cities, population } from "./data.ts";
import { asof } from "./place-frame.ts";
import { headline, type Context, type SubPage } from "./place.ts";
import { receiptRows } from "./receipts.ts";

/** The state's cities on this site: its Cities tab, or a page under its Local tab. */
export function citiesPage(c: Context): SubPage {
  const list = cities(c.data).filter((p) => p.place.stateId === c.file.place.id);
  const rows = list.map((p) => {
    const h = headline(p, "city_government");
    const record =
      h === null
        ? undefined
        : p.records.find((r) => r.scope === "city_government" && r.fiscalYear === h.year);
    const pop = h === null ? null : population(p, h.year);
    const fy = h === null ? "" : fiscalYear(h.year, p.place.fiscalYear);
    const flag =
      h === null
        ? ""
        : h.estimated
          ? " (Census estimate)"
          : h.understated
            ? " (Census counts less than the city's audit)"
            : "";
    const missing = `<span class="muted">Not reported</span>`;
    return {
      name: p.place.name,
      cells: [
        `<a href="/${esc(p.place.slug)}/">${esc(p.place.name)}</a>`,
        pop === null || record === undefined
          ? missing
          : figure({
              display: show({ kind: "value", amount: pop }, "count"),
              label: `Population of ${p.place.name}, ${fy}`,
              size: "small",
              receipt: receiptRows(c.data, record, "population"),
            }),
        record === undefined || h?.perResident == null
          ? missing
          : `${figure({ display: showPerPerson(record.spending.total, pop), label: `${p.place.name}: spending per resident, ${fy}`, size: "small", receipt: receiptRows(c.data, record, "spending.total") })}${esc(flag)}`,
        esc(fy),
      ],
      values: { pop, per: h?.perResident ?? null },
    };
  });
  const table = sortTable({
    id: "cities-table",
    caption: `Cities in ${c.name}`,
    columns: [
      { label: "City" },
      { label: "Population", numeric: true },
      { label: "Spent per resident", numeric: true },
      { label: "Year" },
    ],
    rows,
    // Highest spending per resident first: the comparison the page is for.
    sorts: [
      { id: "per", label: "Per resident" },
      { id: "pop", label: "Population" },
      { id: "name", label: "Name" },
    ],
  });
  const head = pageHead({
    above: asof(c),
    title: `Cities in ${c.name}`,
    sub: "City governments only. Their budgets are part of the state-and-local figures, not the state government's.",
  });
  return {
    path: `${c.file.place.slug}/cities`,
    title: "Cities",
    description: `The cities in ${c.name} on this site, with spending per resident.`,
    body: `${head}${stack(card({ id: "cities", title: "Every city", body: table }))}`,
  };
}
