// A place's Overview (docs/redesign-2026-12.md §5): its headline figures, where the money goes
// and comes from, the household calculator, links to its other tabs and places to compare it with.
import { isBienniumOnly } from "../../schema/budgets.ts";
import { card, grid, kpis, linkCard, note, stack, type Kpi } from "../ui/components/kit.ts";
import { perHundredBar } from "../ui/components/per-hundred.ts";
import { count, money, show, showPerPerson } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { categoryChanges, people, positive, sliceRows } from "./category-rows.ts";
import { cities, placeLabel, states } from "./data.ts";
import { deepLinkFor } from "./deep-links.ts";
import { extraLinkCards } from "./extra-tabs.ts";
import { extras } from "./extras-data.ts";
import { findingsPath } from "./findings-words.ts";
import { SCOPE_LABELS } from "./labels.ts";
import { possessive, possessiveName } from "./names.ts";
import { comparePath, neighbors } from "./neighbors.ts";
import { frame, tabHref } from "./place-frame.ts";
import {
  capital,
  changeFrom,
  contractsNote,
  estimated,
  federalAidPointer,
  firstScreen,
  fyOf,
  revenueEntries,
  runsSchools,
  spendingEntries,
  switcher,
  understated,
  type CityFlows,
  type Context,
} from "./place.ts";
import { chip, chips, receiptRows, sourceRows } from "./receipts.ts";
import { placeScopes, scopeBase } from "./tabs.ts";
import { citySingleAudit, transparencyLinkCard } from "./transparency-card.ts";

function calculator(c: Context): { form: string; what: string } {
  const total = c.latest.spending.total;
  const pop = people(c);
  if (total.kind !== "value" || pop === null)
    return {
      form: "",
      what: `<p class="calc-what">Per-resident figures wait for Census's population estimate for ${esc(c.fy)}, so this card shows totals.</p>`,
    };
  const each = total.amount / pop;
  const passes =
    c.scope === "state_government"
      ? " It includes aid the state passes to cities, counties and school districts."
      : "";
  const label = c.file.place.kind === "city" ? c.name : c.inName;
  return {
    form: `<form class="calc js-only" aria-describedby="calc-what" data-per-person="${each}">
<label for="hh">People in your household</label>
<input id="hh" name="hh" type="number" min="1" max="20" value="1" inputmode="numeric">
<p class="calc-res">Your household's share of this spending: <output for="hh" id="hh-total" aria-live="polite">${esc(money(each))}</output></p>
</form>`,
    what: `<p class="calc-what" id="calc-what">Spending divided by ${esc(possessive(label))} ${esc(count(pop))} residents<span class="js-only">, times the people in your household</span>. It isn't your tax bill: federal aid, fees and borrowing pay for part of it, and businesses and visitors pay taxes too.${passes}</p>`,
  };
}

function overviewKpis(c: Context): string {
  const total = c.latest.spending.total;
  const pop = people(c);
  const perNow = total.kind === "value" && pop !== null ? total.amount / pop : null;
  const before = c.previous;
  const popBefore = before === undefined ? null : people(c, before);
  const perBefore =
    before !== undefined && before.spending.total.kind === "value" && popBefore !== null
      ? before.spending.total.amount / popBefore
      : null;
  const prevLabel = before === undefined ? "" : fyOf(c, before.fiscalYear);
  const debtNow = c.latest.debtOutstanding;
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  const city = flows as (typeof flows & CityFlows) | undefined;
  const ffy = flows === undefined ? "" : `federal fiscal ${flows.fiscalYear}`;
  const geo = flows?.sourceIds.find((id) => id.includes("geography")) ?? flows?.sourceIds[0] ?? "";
  const awards: Kpi =
    flows === undefined
      ? {
          display: { kind: "not_reported" },
          label: "Federal awards",
          exactLabel: "Federal awards",
        }
      : c.file.place.kind === "city" && city?.headline !== undefined
        ? {
            display: show({ kind: "value", amount: city.headline }),
            label: `Federal awards to the ${c.govNoun}, ${ffy}`,
            exactLabel: `Federal awards to the ${c.govNoun}, ${ffy}`,
            receipt: sourceRows(c.data, geo),
            sub:
              contractsNote(flows.byType) === "" && flows.population !== null && city.headline > 0
                ? `${esc(money(city.headline / flows.population.value))} per resident`
                : undefined,
          }
        : {
            display: show({ kind: "value", amount: flows.byType.total }),
            label: `Federal awards obligated, ${ffy}`,
            exactLabel: `Federal awards for work in ${c.inName}, ${ffy}`,
            receipt: sourceRows(c.data, geo),
          };
  const debtPer = debtNow.kind === "value" && pop !== null ? debtNow.amount / pop : null;
  return kpis(`Key figures, ${c.fy}`, [
    {
      display: showPerPerson(total, pop),
      label: `Spent per resident, ${c.fy}`,
      exactLabel: `Spending per resident, ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "population"),
      change: changeFrom(c, perNow, perBefore, prevLabel, "spending"),
      accent: true,
      whyHref: "/methods/#missing",
    },
    {
      display: show(c.latest.revenue.total),
      label: `Took in, ${c.fy}`,
      exactLabel: `Revenue, ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "revenue.total"),
      whyHref: "/methods/#missing",
    },
    {
      display: show(debtNow),
      label: `Debt at the end of ${c.fy}`,
      exactLabel: `Debt outstanding, end of ${c.fy}`,
      receipt: receiptRows(c.data, c.latest, "debtOutstanding"),
      sub: debtPer === null ? undefined : `${esc(money(debtPer))} per resident`,
      whyHref: "/methods/#missing",
    },
    awards,
  ]);
}

function whereItGoes(c: Context): string {
  const entries = spendingEntries(c, c.latest);
  const parts = entries.map((e) => e.part);
  if (!parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)) {
    return card({
      id: "where-it-goes",
      title: "Where it goes",
      body: `<p class="cap">Census didn't publish a breakdown of ${esc(c.fy)} spending for ${esc(c.who)}.</p>`,
    });
  }
  const changes = categoryChanges(
    c,
    entries,
    c.previous === undefined ? [] : spendingEntries(c, c.previous),
    "spending",
  );
  const { form, what } = calculator(c);
  const per = form !== "";
  const { rows, extra } = sliceRows(c, parts, {
    kind: "spending",
    perResident: per,
    drawerId: "spending-rest",
    changes,
  });
  const as = estimated(c.latest)
    ? ", as Census estimated it"
    : understated(c.latest, "spending")
      ? ", as Census counts it"
      : "";
  const bar = perHundredBar({
    title: `Of every $100 ${c.their === "its" ? "it" : "they"} spent${as}`,
    parts: positive(parts),
    level: 3,
    compact: true,
  });
  const whoRuns =
    c.file.place.kind === "city" && c.file.responsibilities !== null
      ? `<p class="cap">${runsSchools(c.file) ? "The city runs its own public schools, so they are in these figures." : "Schools and other services run by separate governments aren't in these figures."} <a href="${tabHref(c, "spending")}#who-runs-what">Who runs what</a></p>`
      : "";
  const label = c.file.place.kind === "city" ? c.name : c.inName;
  return card({
    id: "where-it-goes",
    title: "Where it goes",
    cap: per
      ? `${esc(capital(c.fy))} spending by category, divided by everyone who lives in ${esc(label)}. Per resident unless it says total; changes are after inflation.`
      : `${esc(capital(c.fy))} spending by category.`,
    body: `${form}${what}${bar}${rows}${whoRuns}${extra}`,
    foot: `${chips(chip(c.data, c.latest, "spending.total", `Spending, ${c.fy}`, "spending"), chip(c.data, c.latest, "population", `Population, ${c.fy}`, "population"))}<a class="more" href="${tabHref(c, "spending")}">Every category →</a>`,
  });
}

function whereItComesFrom(c: Context): string {
  const entries = revenueEntries(c, c.latest);
  const parts = entries.map((e) => e.part);
  const total = c.latest.revenue.total;
  if (!parts.some((p) => p.amount.kind === "value" && p.amount.amount > 0)) {
    return card({
      id: "where-it-comes-from",
      title: "Where it comes from",
      body: `<p class="cap">Census didn't publish a breakdown of ${esc(c.fy)} revenue for ${esc(c.who)}.</p>`,
    });
  }
  const { rows, extra } = sliceRows(c, parts, {
    kind: "revenue",
    perResident: false,
    drawerId: "revenue-rest",
  });
  const as = estimated(c.latest)
    ? ", as Census estimated it"
    : understated(c.latest, "revenue")
      ? ", as Census counts it"
      : "";
  return card({
    id: "where-it-comes-from",
    title: "Where it comes from",
    cap: `${esc(capital(c.fy))} revenue by source${total.kind === "value" ? `: ${esc(money(total.amount, { words: true }))}` : ""}.`,
    body: `${perHundredBar({ title: `Of every $100 ${c.their === "its" ? "it" : "they"} took in${as}`, parts: positive(parts), level: 3, compact: true })}${rows}${federalAidPointer(c)}${extra}`,
    foot: `${chips(chip(c.data, c.latest, "revenue.total", `Revenue, ${c.fy}`, "revenue"))}<a class="more" href="${tabHref(c, "revenue")}">Every source →</a>`,
  });
}

function linkCards(c: Context): string {
  const cards: string[] = [];
  const flows = c.data.flows.byPlace.get(c.file.place.id);
  if (flows !== undefined)
    cards.push(
      linkCard({
        href: tabHref(c, "federal-money"),
        eyebrow: "Federal money",
        big: money(flows.byType.total),
        text: `obligated for work in ${esc(c.inName)} in federal fiscal ${flows.fiscalYear}`,
      }),
    );
  const audits = c.data.findings.byPlace.get(c.file.place.id);
  const latest = audits?.audits[0];
  if (audits !== undefined)
    cards.push(
      linkCard({
        href: `/${findingsPath(c.file.place.slug)}/`,
        eyebrow: "What auditors found",
        big:
          latest === undefined
            ? "No audit on file"
            : `${count(latest.counts.findings)} finding${latest.counts.findings === 1 ? "" : "s"}`,
        text:
          latest === undefined
            ? "The Federal Audit Clearinghouse has no recent single audit for this government"
            : `in the latest single audit of federal programs${latest.counts.repeatFindings > 0 ? `, ${count(latest.counts.repeatFindings)} of them repeats` : ""}`,
      }),
    );
  // A state's third card is its transparency evidence; a city's (and DC's, without one) its debt.
  const transparency = transparencyLinkCard(c.data, c.file);
  if (transparency !== "") cards.push(transparency);
  const debtNow = c.latest.debtOutstanding;
  if (transparency === "" && debtNow.kind === "value")
    cards.push(
      linkCard({
        href: tabHref(c, "debt"),
        eyebrow: extras(c.data, c.file).pensionsFor(c.scope) === null ? "Debt" : "Pensions & debt",
        big: money(debtNow.amount),
        text: `owed on bonds and other borrowing at the end of ${esc(c.fy)}`,
      }),
    );
  // The place's other datasets, each a card when its file is here (checkbook, budget, workforce).
  cards.push(...extraLinkCards(c, (key) => tabHref(c, key)));
  const pension = extras(c.data, c.file).pensionsFor(c.scope);
  if (pension !== null && transparency !== "")
    cards.push(
      linkCard({
        href: tabHref(c, "debt"),
        eyebrow: "Pensions & debt",
        big: debtNow.kind === "value" ? money(debtNow.amount) : "Pensions",
        text: `owed at the end of ${esc(c.fy)}, with the public pension systems' assets, members and funded status`,
      }),
    );
  const deep = deepLinkFor(c.file.place.id);
  if (deep !== undefined)
    cards.push(
      linkCard({
        href: deep.href,
        eyebrow: "Go deeper",
        big: deep.name,
        text: esc(deep.line),
        external: true,
        wide: true,
      }),
    );
  return `${cards.length === 0 ? "" : grid(3, ...cards)}${citySingleAudit(c.data, c.file)}`;
}

export function compareChips(c: Context): string {
  if (c.file.place.kind === "state") {
    const names = new Map(states(c.data).map((s) => [s.place.slug, s.place.name]));
    const near = neighbors(c.file.place.slug)
      .filter((n) => names.has(n))
      .sort((a, b) => (names.get(a) ?? a).localeCompare(names.get(b) ?? b));
    const list = cities(c.data).filter((p) => p.place.stateId === c.file.place.id);
    const compare =
      near.length === 0
        ? ""
        : `<nav class="jump" aria-label="Compare ${esc(c.inName)} with a neighboring state">${near
            .map(
              (n) =>
                `<a href="${esc(comparePath([c.file.place.slug, n], c.scope === "state_government" ? "state_government" : undefined))}">${esc(c.name)} and ${esc(names.get(n) ?? n)}</a>`,
            )
            .join("")}</nav>`;
    const cityChips =
      list.length === 0
        ? ""
        : `<nav class="jump" aria-label="Cities in ${esc(c.name)}">${list
            .slice(0, 6)
            .map((p) => `<a href="/${esc(p.place.slug)}/">${esc(p.place.name)}</a>`)
            .join(
              "",
            )}${list.length > 6 ? `<a href="/${esc(c.file.place.slug)}/cities/">All cities</a>` : ""}</nav>`;
    return [
      compare === "" ? "" : `<h2 class="chips-h">Compare</h2>${compare}`,
      cityChips === "" ? "" : `<h2 class="chips-h">Cities in ${esc(c.name)}</h2>${cityChips}`,
    ].join("");
  }
  if (c.file.place.kind === "city") {
    const state = c.data.places.find((p) => p.place.id === c.file.place.stateId);
    if (state === undefined) return "";
    return `<h2 class="chips-h">${esc(state.place.name)}</h2><nav class="jump" aria-label="${esc(state.place.name)}"><a href="/${esc(state.place.slug)}/">${esc(state.place.name)} state government</a>${placeScopes(state).includes("state_and_local") ? `<a href="/${esc(scopeBase(state, "state_and_local"))}/">${esc(state.place.name)} state and local governments</a>` : ""}</nav>`;
  }
  return "";
}

function cantShow(c: Context): string {
  const x = extras(c.data, c.file);
  const items = [
    x.checkbook === null
      ? "<li>Who was paid: Census counts spending by category, not payments to anyone.</li>"
      : `<li>Who was paid is on the <a href="${tabHref(c, "agencies")}">Payees</a> tab, from the government's own payment records: a different measure from these figures.</li>`,
    `<li>Whether spending was proper. That's the auditors' job: see <a href="/${esc(findingsPath(c.file.place.slug))}/">Audits</a>.</li>`,
    x.budgets.length === 0
      ? "<li>This year: Census publishes about two years after a fiscal year ends.</li>"
      : `<li>This year: Census publishes about two years after a fiscal year ends, so the ${x.budgets.every(isBienniumOnly) ? "latest two-year budget" : "plan for this year"} is on <a href="${tabHref(c, "budget")}">Budget</a>, from the government's own books.</li>`,
    x.workforceFor(c.scope) === null
      ? ""
      : `<li>Who does the work: employees and their March pay are on <a href="${tabHref(c, "workforce")}">Workforce</a>, a different measure from spending.</li>`,
    x.pensionsFor(c.scope) === null
      ? "<li>Future pension promises: debt here is borrowing only.</li>"
      : `<li>Future pension promises: debt here is borrowing only; pension systems' assets and funded status are on <a href="${tabHref(c, "debt")}">Pensions &amp; debt</a>.</li>`,
    "<li>Utilities, liquor stores and pension funds a government runs as businesses: Census general spending leaves them out by definition.</li>",
  ];
  return note(
    `<ul>${items.join("")}</ul><p><a href="${tabHref(c, "sources")}">Every source and note</a></p>`,
    "What these numbers can't show",
    2,
  );
}

export function renderOverview(c: Context): string {
  const body = `${firstScreen(c)}
${switcher(c)}
${stack(overviewKpis(c), grid(2, whereItGoes(c), whereItComesFrom(c)), linkCards(c), compareChips(c), cantShow(c))}`;
  const label = placeLabel(c.data, c.file);
  const scopeWords =
    c.file.place.kind === "city" ? c.govNoun : SCOPE_LABELS[c.scope].short.toLowerCase();
  return frame(
    c,
    "overview",
    "Overview",
    c.file.place.kind === "city"
      ? `Where public money in ${label} comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`
      : `Where ${possessiveName(c.name)} public money comes from and where it goes: ${scopeWords} revenue, spending and debt, with every figure linked to its official source.`,
    body,
  );
}
