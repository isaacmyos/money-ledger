// The redesign's components (site/ui/components/kit.ts): the segmented control's two kinds, bar
// rows that draw no bar for a missing value, KPI tiles that keep their place when a value is
// missing, and the CSP rule that none of them writes a style attribute.
import { describe, expect, it } from "vitest";
import type { Amount } from "../../schema/types.ts";
import {
  barRows,
  card,
  changePill,
  gapList,
  histogram,
  kpis,
  linkCard,
  mixBar,
  segButtons,
  segLinks,
  sparkline,
} from "../../site/ui/components/kit.ts";
import { LAZY_ROWS, sortTable } from "../../site/ui/components/sort-table.ts";
import { compare, show } from "../../site/ui/format.ts";
import { uiCss } from "../../site/ui/assets.ts";

const v = (amount: number): Amount => ({ kind: "value", amount });
const NR: Amount = { kind: "not_reported" };

describe("segmented control", () => {
  it("as buttons: one pressed, in a labeled group, hidden without JavaScript", () => {
    const html = segButtons("Show the chart in", [
      { value: "actual", label: "Dollars", pressed: false },
      { value: "per-person", label: "Per person", pressed: true },
    ]);
    expect(html).toContain('class="seg js-only" role="group" aria-label="Show the chart in"');
    expect(html).toContain('data-show="per-person" aria-pressed="true"');
    expect(html).toContain('data-show="actual" aria-pressed="false"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  });

  it("as links: works without JavaScript, the current one marked aria-current", () => {
    const html = segLinks("Which governments", [
      { label: "State government", href: "/mn/", current: true },
      { label: "State and local", href: "/mn/state-and-local/", current: false },
    ]);
    expect(html).toMatch(/^<nav class="seg seg--links" aria-label="Which governments">/);
    expect(html).toContain('<a href="/mn/" aria-current="page">State government</a>');
    expect(html).toContain('<a href="/mn/state-and-local/">State and local</a>');
    expect(html).not.toContain("js-only");
  });

  it("slides its thumb by stylesheet rules, not inline variables", () => {
    const css = uiCss();
    expect(css).toContain(".seg:has(> :nth-child(3):last-child)");
    expect(css).toContain(
      '.seg:has(> :nth-child(2)[aria-pressed="true"], > :nth-child(2)[aria-current])',
    );
    expect(css).toContain("transform: translateX(calc(100% * var(--x)))");
  });
});

describe("bar rows", () => {
  const html = barRows([
    { name: "Police", display: show(v(812)), exactLabel: "Police", bar: 0.5, perPerson: 812.4 },
    { name: "Fire", display: show(NR), exactLabel: "Fire", bar: 0.2 },
    { name: "Parks", display: show(v(90)), exactLabel: "Parks", bar: null },
  ]);
  const rows = html.split("<li").slice(1);

  it("draw a bar for a value, sized as an SVG attribute", () => {
    expect(rows[0]).toContain('<rect class="fill" width="50%"');
    expect(rows[0]).toContain('data-per-person="812.4"');
  });

  it("draw no bar for a missing value, and say it is not reported", () => {
    expect(rows[1]).toContain('class="row row--none"');
    expect(rows[1]).not.toContain("row-track");
    expect(rows[1]).toContain("Not reported");
    expect(rows[1]).not.toMatch(/\$0\b/);
  });

  it("draw no bar when asked for none", () => {
    expect(rows[2]).not.toContain("row-track");
  });
});

describe("KPI tiles", () => {
  const html = kpis("Key figures", [
    {
      display: show(v(10_477)),
      label: "Spent per resident",
      exactLabel: "Spending per resident",
      change: compare(10_477, 10_045, "fiscal 2023", "per resident"),
      accent: true,
    },
    {
      display: show(NR),
      label: "Debt outstanding",
      exactLabel: "Debt",
      whyHref: "/methods/#missing",
    },
  ]);

  it("keep a missing value's tile, with its label and the missing state", () => {
    expect(html.match(/class="kpi[ "]/g)).toHaveLength(2);
    expect(html).toContain('data-n="2"');
    const debt = html.split('<div class="kpi')[2] ?? "";
    expect(debt).toContain("Debt outstanding");
    expect(debt).toContain("fig--missing");
    expect(debt).toContain("Not reported");
  });

  it("give the change as an arrow and words, never color alone", () => {
    expect(html).toContain('▲ </span>4.3%<span class="sr"> more per resident than fiscal 2023');
    expect(changePill(null)).toBe("");
  });
});

describe("the rest of the kit", () => {
  it("writes no style attribute anywhere", () => {
    const all = [
      card({ title: "T", body: "<p>b</p>", cap: "c", foot: "f" }),
      linkCard({ href: "/x/", eyebrow: "E", big: "$1B", text: "t" }),
      gapList([{ status: "not_found", title: "T", body: "b" }]),
      sparkline([1, 2, null, 3]),
      mixBar(
        [
          { label: "A", value: "1", amount: 1 },
          { label: "B", value: "2", amount: 2 },
        ],
        "A and B",
      ),
      histogram("h", "Months", [
        { label: "Jan", amount: 1, text: "$1" },
        { label: "Feb", amount: null, text: "Not reported" },
      ]),
    ].join("");
    expect(all).not.toMatch(/\sstyle=/);
  });

  it("leaves a missing month out of the histogram instead of drawing zero", () => {
    const html = histogram("h", "Months", [
      { label: "Jan", amount: 5, text: "$5" },
      { label: "Feb", amount: null, text: "Not reported" },
    ]);
    expect(html.match(/<rect class="hist-bar"/g)).toHaveLength(1);
    expect(html).toContain("<td>Not reported</td>");
  });

  it("marks an unmet criterion with the attention badge and its icon", () => {
    const html = gapList([{ status: "not_found", title: "Budget as data", body: "x" }]);
    expect(html).toContain('class="badge badge--not-found"><svg');
    expect(html).toContain("Not found");
  });
});

describe("a long sort table", () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    name: `Agency ${String(i).padStart(2, "0")}`,
    cells: [`Agency ${i}`, String(i)],
    values: { amount: i },
  }));
  const props = {
    id: "t",
    caption: "Agencies",
    columns: [{ label: "Agency" }, { label: "Paid", numeric: true }],
    rows,
    sorts: [
      { id: "amount", label: "Largest" },
      { id: "name", label: "Name" },
    ],
  };

  it("shows each order's first rows and a no-JavaScript control for the rest", () => {
    const html = sortTable({ ...props, limit: { rows: 25, noun: "agencies" } });
    // Every row stays in the page; 15 of 40 are folded in each of the two orders.
    expect(html.match(/<tr class="st-x">/g)).toHaveLength(30);
    expect(html).toContain('<input class="st-more-in" type="checkbox">');
    expect(html).toContain("Show all 40 agencies");
    expect(uiCss()).toContain(".st:has(.st-more-in:not(:checked)) .st-x");
  });

  it("doesn't fold a table only a few rows over the limit", () => {
    const html = sortTable({ ...props, rows: rows.slice(0, 28), limit: { rows: 25, noun: "x" } });
    expect(html).not.toContain("st-x");
    expect(html).not.toContain("st-more");
  });

  it("draws a very long table's other orders from row numbers, not again in full", () => {
    const many = Array.from({ length: LAZY_ROWS + 1 }, (_, i) => ({
      name: `Agency ${String(i).padStart(3, "0")}`,
      cells: [`Agency ${String(i).padStart(3, "0")}`, String(i)],
      values: { amount: i },
    }));
    const html = sortTable({
      ...props,
      rows: many,
      limit: { rows: 25, noun: "agencies" },
      lazyOrders: true,
    });
    // The rows once, in the first order (largest first); the name order is their row numbers.
    expect(html.match(/<th scope="row">/g)).toHaveLength(many.length);
    const order = /<tbody class="st-by-1" data-order="([\d,]+)"><\/tbody>/.exec(html)?.[1];
    expect(order?.split(",").map(Number)).toEqual(many.map((_, i) => many.length - 1 - i));
    // Without JavaScript only the first order is offered.
    expect(html).toMatch(/<label class="js-only"><input class="st-opt-1"/);
    expect(html).not.toMatch(/<label class="js-only"><input class="st-opt-0"/);
    // A table that doesn't ask for it sorts without JavaScript, however long.
    const full = sortTable({ ...props, rows: many });
    expect(full.match(/<th scope="row">/g)).toHaveLength(many.length * 2);
    expect(full).not.toContain("data-order");
    expect(full).not.toContain("js-only");
  });
});
