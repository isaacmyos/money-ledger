// The Budget and Agencies & payees tabs of a place without that data. Every state and city has
// both tabs (tabs.ts), so a reader can tell a government that doesn't publish its payments or its
// budget in a form we can read (data/gaps.json, in words for readers, with the official page to
// look at) from one nobody has read yet, which says so plainly. Either way the page points to
// what the site does show instead.
import type { Gap, GapDataset } from "../../schema/gaps.ts";
import { card, note, pageHead, stack } from "../ui/components/kit.ts";
import { date } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import type { Context } from "./place.ts";
import { cityGovernment, possessiveName } from "./names.ts";
import { grantsFile, grantsHref } from "./grants.ts";
import { contractsLine } from "./contracts.ts";
import { capitalLine } from "./capital.ts";
import { tabsFor, type TabKey } from "./tabs.ts";

/** The reader-facing reason a place has no checkbook, budget or payroll file, if one is recorded. */
export function gapFor(c: Pick<Context, "data" | "file">, dataset: GapDataset): Gap | undefined {
  return c.data.gaps?.get(`${c.file.place.id} ${dataset}`);
}

/** Each dataset's "Why there's no …" title, on its tab and in the Sources tab. */
export const WHY_TITLE: Record<GapDataset, string> = {
  budget: "Why there's no budget here",
  checkbook: "Why there's no checkbook here",
  payroll: "Why there's no payroll file here",
  local: "Why there are no local governments here yet",
  fiscal: "Why there are no General Fund or rainy-day fund balances here",
  grants: "Why its own grant data isn't here",
  auditor_reports: "Why the state auditor's reports aren't listed here",
  contracts: "Why its own contract data isn't here",
  tax_breaks: "Why its tax expenditure report isn't here",
  capital: "Why its own capital budget data isn't here",
};

/** "See it yourself: <a>A</a> or <a>B</a>." */
export function seeIt(gap: Gap): string {
  if (gap.links.length === 0) return "";
  const links = gap.links.map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`);
  const words =
    links.length === 1 ? links[0] : `${links.slice(0, -1).join(", ")} or ${links.at(-1) ?? ""}`;
  return `<p>See it for yourself: ${words}.</p>`;
}

/** The panel that says why: the recorded reason, or that it hasn't been added yet. */
export function whyPanel(c: Context, dataset: GapDataset): string {
  const gap = gapFor(c, dataset);
  const title = WHY_TITLE[dataset];
  const whose = possessiveName(c.name);
  const what = dataset === "budget" ? `${whose} budget books` : `${whose} payment records`;
  const body =
    gap === undefined
      ? `<p>It hasn't been added to this site yet: ${esc(what)} haven't been read and checked for it so far.</p>`
      : `<p>${esc(gap.text)}</p>${seeIt(gap)}<p class="cap">Checked ${esc(date(gap.checked))}.</p>`;
  return note(body, title, 2);
}

/** A tab's address, if the place has that tab. */
function hrefOf(c: Context, key: TabKey): string | null {
  const tab = tabsFor(c.data, c.file, c.scope).find((t) => t.key === key);
  return tab === undefined ? null : `/${tab.path}/`;
}

function instead(c: Context, dataset: GapDataset): string {
  const link = (key: TabKey, label: string, before: string, after = ""): string => {
    const href = hrefOf(c, key);
    return href === null
      ? ""
      : `<li>${before}<a href="${esc(href)}">${esc(label)}</a>${after}</li>`;
  };
  const census = ` Census publishes about two years after a fiscal year ends; its latest year here is ${esc(c.fy)}.`;
  const items =
    dataset === "budget"
      ? [
          link(
            "spending",
            "Where it goes",
            "What was actually spent, by function, from Census: ",
            `.${census}`,
          ),
          link("revenue", "Where it comes from", "Where the money came from, by source: ", "."),
          link("debt", "Debt", "What it owes on bonds and other borrowing: ", "."),
        ]
      : [
          link(
            "spending",
            "Where it goes",
            "Spending by function, from Census (what it was spent on, not who was paid): ",
            `.${census}`,
          ),
          link(
            "federal-money",
            "Federal money",
            `Federal grants and contracts for work in ${esc(c.inName)}, by program: `,
            ".",
          ),
          link("workforce", "Workforce", "Employees and March payroll, by function: ", "."),
          link("audits", "Audits", "What auditors found in its federal programs: ", "."),
          link(
            "transparency",
            "Transparency",
            `What ${esc(c.inName)} publishes about its money, with links to its own pages: `,
            ".",
          ),
        ];
  // Federal subawards cover every place, so the Grants page is there without a checkbook.
  if (dataset === "checkbook" && grantsFile(c.data, c.file.place.id) !== null)
    items.unshift(
      `<li>Federal grant money ${esc(government(c))} passed on to organizations, from its reports to USAspending: <a href="${esc(grantsHref(c))}">Grants to organizations</a>.</li>`,
    );
  // The place's own contract data, or why it isn't here (pages/contracts.ts).
  const contracts = dataset === "checkbook" ? contractsLine(c) : "";
  if (contracts !== "") items.push(`<li>${contracts.replace(/^<p[^>]*>|<\/p>$/g, "")}</li>`);
  // The place's own capital budget data, or why it isn't here (pages/capital.ts).
  const capital = dataset === "budget" ? capitalLine(c) : "";
  if (capital !== "") items.push(`<li>${capital.replace(/^<p[^>]*>|<\/p>$/g, "")}</li>`);
  items.push(
    link("sources", "Sources", "Every dataset behind these pages, and what each covers: ", "."),
  );
  return card({
    id: "instead",
    title: "What this site shows instead",
    body: `<ul class="notes">${items.filter((i) => i !== "").join("")}</ul>`,
  });
}

/** The government in a sentence: "Texas's state government", "the City and County of Denver". */
function government(c: Context): string {
  return c.file.place.kind === "city" ? cityGovernment(c.file).who : c.who;
}

export function budgetGapTab(c: Context): string {
  return `${pageHead({
    title: "Budget",
    sub: `What ${esc(government(c))} proposed and adopted, from its own budget books. They aren't on this site, and this page says why.`,
  })}${stack(whyPanel(c, "budget"), instead(c, "budget"))}`;
}

export function agenciesGapTab(c: Context): string {
  const isCity = c.file.place.kind === "city";
  return `${pageHead({
    title: isCity ? "Departments and payees" : "Agencies and payees",
    sub: `Who ${esc(government(c))} paid, from its own payment records. They aren't on this site, and this page says why.`,
  })}${stack(whyPanel(c, "checkbook"), instead(c, "checkbook"))}`;
}

/** One sentence for the Sources tab's coverage list. */
export function gapSentence(c: Context, dataset: GapDataset, href: string): string {
  const gap = gapFor(c, dataset);
  const label = WHY_TITLE[dataset];
  return gap === undefined
    ? `<p>Not added yet. <a href="${esc(href)}">${esc(label)}</a></p>`
    : `<p>${esc(gap.text)} <a href="${esc(href)}">${esc(label)}</a></p>`;
}
