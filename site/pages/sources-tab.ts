// A place's Sources tab (docs/redesign-2026-12.md §4.2): every dataset behind its pages, what
// each covers or why it isn't here, and every note on its figures by year.
import type { Scope } from "../../schema/types.ts";
import { card, gapList, pageHead, stack, type GapItem } from "../ui/components/kit.ts";
import { fiscalYear } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { noteHtml } from "../ui/words.ts";
import { placeLabel, readerNotes, series } from "./data.ts";
import { extras, payrollScope } from "./extras-data.ts";
import { findingsPath } from "./findings-words.ts";
import { gapFor, gapSentence, seeIt } from "./gap-tabs.ts";
import { pricesUpdated } from "./inflation.ts";
import { SCOPE_LABELS } from "./labels.ts";
import { possessiveName } from "./names.ts";
import { compareChips } from "./overview-tab.ts";
import { asof, frame, tabHref } from "./place-frame.ts";
import { capital, soleGovernment, type Context } from "./place.ts";
import { placeSources, sourcesTable } from "./place-sources.ts";
import { chip, chips } from "./receipts.ts";
import { placeScopes } from "./tabs.ts";

/**
 * The coverage list (§4.2 Sources): "Included" for what the tabs show, "Coming" when the file or
 * a pipeline for it is in the repository and its tab isn't built yet, "Not available" otherwise.
 */
function coverageOf(c: Context): GapItem[] {
  const x = extras(c.data, c.file);
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  const audits = c.data.findings.byPlace.get(c.file.place.id);
  const years = c.records.map((r) => r.fiscalYear);
  const span = `${Math.min(...years)} to ${Math.max(...years)}`;
  const avail = c.data.availability;
  const id = c.file.place.id;
  const checkbookPipe = avail?.checkbookPipelines.has(id) === true;
  const budgetPipe = avail?.budgetPipelines.has(id) === true;
  const coming = (title: string, why: string): GapItem => ({
    status: "coming",
    title,
    body: `<p>${why}</p>`,
  });
  const items: GapItem[] = [
    {
      status: "included",
      title: "Census government finances",
      body: `<p>Revenue, spending and debt, fiscal ${esc(span)}.</p>${chips(chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"))}`,
    },
    {
      status: "included",
      title: "Census population estimates",
      body: `<p>July 1 of each year, for every per-resident figure.</p>${chips(chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"))}`,
    },
    {
      status: c.data.cpi === null ? "not_available" : "included",
      title: "Consumer prices (BLS CPI-U)",
      body: `<p>Averaged over each fiscal year's months, to adjust for inflation.${
        c.data.cpi === null ? "" : ` ${esc(pricesUpdated(c.data) ?? "")}`
      }</p>`,
    },
    flows === undefined
      ? {
          status: "not_available",
          title: "Federal awards (USAspending)",
          body: "<p>No federal awards file for this place.</p>",
        }
      : {
          status: "included",
          title: "Federal awards (USAspending)",
          body: `<p>Federal fiscal ${flows.fiscalYear}. <a href="${tabHref(c, "federal-money")}">Federal money</a></p>`,
        },
    audits === undefined
      ? {
          status: "not_available",
          title: "Single audits (Federal Audit Clearinghouse)",
          body: "<p>No findings file for this place.</p>",
        }
      : {
          status: "included",
          title: "Single audits (Federal Audit Clearinghouse)",
          body: `<p><a href="/${esc(findingsPath(c.file.place.slug))}/">Audits</a></p>`,
        },
    x.checkbook !== null
      ? {
          status: "included",
          title: "Checkbook (payments)",
          body: `<p>${noteHtml(x.checkbook.basis)} <a href="${tabHref(c, "agencies")}">Payees</a></p>`,
        }
      : gapFor(c, "checkbook") === undefined &&
          (avail?.files.checkbooks.has(id) === true || checkbookPipe)
        ? coming(
            "Checkbook (payments)",
            `Payment records are being read and checked; until then, <a href="${tabHref(c, "agencies")}">Payees</a> says they haven't been added yet.`,
          )
        : {
            status: "not_available",
            title: "Checkbook (payments)",
            body: gapSentence(c, "checkbook", tabHref(c, "agencies")),
          },
    x.workforceFor(c.scope) !== null
      ? {
          status: "included",
          title: "Public employees (Census ASPEP)",
          body: `<p><a href="${tabHref(c, "workforce")}">Workforce</a></p>`,
        }
      : avail?.files.workforce.has(id) === true
        ? coming(
            "Public employees (Census ASPEP)",
            "Employees and March payroll by function; the Workforce tab appears when it is built.",
          )
        : {
            status: "not_available",
            title: "Public employees (Census ASPEP)",
            body: "<p>Census has no employment figures for this government.</p>",
          },
    // The government's own payroll file, in the scope it describes (pages/payroll.ts).
    ...(c.scope !== payrollScope(c.file)
      ? []
      : [
          x.payrollFor(c.scope) !== null
            ? ({
                status: "included",
                title: "Payroll (the government's own files)",
                body: `<p><a href="${tabHref(c, "workforce")}">Workforce</a>: employees, salaries and overtime by agency and job title. People are never named.</p>`,
              } as const)
            : ({
                status: "not_available",
                title: "Payroll (the government's own files)",
                body:
                  x.workforceFor(c.scope) === null
                    ? gapFor(c, "payroll") === undefined
                      ? "<p>Not added yet.</p>"
                      : `<p>${esc(gapFor(c, "payroll")?.text ?? "")}</p>`
                    : gapSentence(c, "payroll", `${tabHref(c, "workforce")}#why-payroll`),
              } as const),
        ]),
    x.pensionsFor(c.scope) !== null
      ? {
          status: "included",
          title: "Public pensions (Census ASPP)",
          body: `<p><a href="${tabHref(c, "debt")}">Pensions &amp; debt</a></p>`,
        }
      : avail?.files.pensions.has(id) === true
        ? coming(
            "Public pensions (Census ASPP)",
            "Pension systems' assets, members and funded status; they join the Debt tab when it is built.",
          )
        : {
            status: "not_available",
            title: "Public pensions (Census ASPP)",
            body: "<p>No pension file for this place.</p>",
          },
    x.budgets.length > 0
      ? {
          status: "included",
          title: "Budget books",
          body: `<p><a href="${tabHref(c, "budget")}">Budget</a></p>`,
        }
      : gapFor(c, "budget") === undefined && (avail?.files.budgets.has(id) === true || budgetPipe)
        ? coming(
            "Budget books",
            `What was proposed and adopted, read from the government's own books; until then, <a href="${tabHref(c, "budget")}">Budget</a> says they haven't been added yet.`,
          )
        : {
            status: "not_available",
            title: "Budget books",
            body: gapSentence(c, "budget", tabHref(c, "budget")),
          },
  ];
  if (c.file.place.kind === "state")
    items.push(
      x.transparency
        ? {
            status: "included",
            title: "Transparency evidence",
            body: `<p><a href="${tabHref(c, "transparency")}">Transparency</a></p>`,
          }
        : {
            status: "included",
            title: "Transparency evidence",
            body: `<p><a href="/transparency/${esc(c.file.place.slug)}/">What ${esc(c.name)} publishes</a></p>`,
          },
    );
  // No national source of General Fund and rainy-day fund balances can be used (gap 5,
  // docs/fiscal-method.md): the Sources tab says why, with the state's own report to look at.
  const fiscal = c.file.place.kind === "state" ? gapFor(c, "fiscal") : undefined;
  if (fiscal !== undefined)
    items.push({
      status: "not_available",
      title: "General Fund and rainy-day fund balances",
      body: `<p>${esc(fiscal.text)}</p>${seeIt(fiscal)}`,
    });
  return items;
}

export function renderSources(c: Context): string {
  const scopes = placeScopes(c.file);
  const all = scopes.flatMap((s) => series(c.file, s).map((r) => ({ s, r })));
  const years = [...new Set(all.map((x) => x.r.fiscalYear))].sort((a, b) => b - a);
  const notesOf = (x: (typeof all)[number]) =>
    readerNotes(x.r.notes).filter(
      (n) => !(soleGovernment(c.file) && /^State and local governments combined\b/.test(n)),
    );
  // A note every year of a scope carries is said once, above the years, instead of in each.
  const every = new Map(
    scopes.map((s) => {
      const records = all.filter((x) => x.s === s);
      const counts = new Map<string, number>();
      for (const x of records)
        for (const n of new Set(notesOf(x))) counts.set(n, (counts.get(n) ?? 0) + 1);
      const shared =
        records.length < 2
          ? []
          : [...counts].filter(([, k]) => k === records.length).map(([n]) => n);
      return [s, new Set(shared)] as const;
    }),
  );
  const scopeHead = (s: Scope) =>
    scopes.length > 1 ? `<h4 class="notes-scope">${esc(SCOPE_LABELS[s].short)}</h4>` : "";
  const common = scopes
    .map((s) => {
      const list = [...(every.get(s) ?? [])].map((n) => `<li>${noteHtml(n)}</li>`).join("");
      return list === "" ? "" : `${scopeHead(s)}<ul class="notes">${list}</ul>`;
    })
    .join("");
  const notes = years
    .map((y, i) => {
      let count = 0;
      const blocks = all
        .filter((x) => x.r.fiscalYear === y)
        .map((x) => {
          const own = notesOf(x).filter((n) => !(every.get(x.s)?.has(n) ?? false));
          count += own.length;
          const list = own.map((n) => `<li>${noteHtml(n)}</li>`).join("");
          return list === "" ? "" : `${scopeHead(x.s)}<ul class="notes">${list}</ul>`;
        })
        .join("");
      if (blocks === "") return "";
      // Each year folds; the newest is open. Links to a year (#fy2021) open it (interactions.ts).
      return `<details class="notes-year" id="fy${y}"${i === 0 ? " open" : ""}><summary><h3>${esc(capital(fiscalYear(y, c.file.place.fiscalYear)))}</h3><span class="notes-count">${count} ${count === 1 ? "note" : "notes"}</span></summary>${blocks}</details>`;
    })
    .join("");
  const everyYear =
    common === ""
      ? ""
      : `<section class="notes-year notes-every" aria-labelledby="fy-every-h"><h3 id="fy-every-h">Every year</h3>${common}</section>`;
  const head = pageHead({
    above: asof(c),
    title: "Sources",
    sub: `Every dataset behind ${esc(possessiveName(c.name))} pages, what each covers, and every note on the figures.`,
  });
  const links = `<ul class="notes"><li><a href="/methods/">How we count</a></li><li><a href="/corrections/">Corrections</a></li><li><a href="/glossary/">Glossary</a></li><li><a href="/data/places/${esc(c.file.place.id)}.json">Download this place's Census data (JSON)</a></li></ul>`;
  const list = sourcesTable(placeSources(c.data, c.file));
  const count = placeSources(c.data, c.file).length;
  const body = `${head}${stack(
    card({ id: "coverage", title: "What's here", body: gapList(coverageOf(c)) }),
    card({
      id: "every-source",
      title: "Every source",
      cap: `${count} ${count === 1 ? "source" : "sources"}: when the publisher last updated each, when we retrieved it, and links to the publisher's page and the file we read.${
        list.since === 0
          ? ""
          : ` ${list.since} ${list.since === 1 ? "was" : "were"} updated by the publisher after we retrieved ${list.since === 1 ? "it" : "them"}.`
      }`,
      body: list.html,
    }),
    card({
      id: "about",
      title: "About these numbers",
      cap: "Census's notes and ours, by year, newest first. Charts ring the years these notes explain.",
      body:
        notes === "" && everyYear === ""
          ? "<p>No notes on these records.</p>"
          : `<div>${everyYear}${notes}</div>`,
    }),
    card({ id: "links", title: "Methods and downloads", body: links }),
    compareChips(c),
  )}`;
  return frame(
    c,
    "sources",
    "Sources",
    `Where every figure for ${placeLabel(c.data, c.file)} comes from, with notes on each year.`,
    body,
  );
}
