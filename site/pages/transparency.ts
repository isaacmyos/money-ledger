// /transparency/: what each state publishes about its money, scored on 16 criteria. One sentence
// and the map first; then the ranked list with category bars, cities' single audits, how the score
// works, and what we couldn't check. Each state has its own page of evidence (transparency-state.ts).
import { latestCityAudit } from "../../pipeline/transparency/audits.ts";
import { CATEGORIES, CRITERIA } from "../../pipeline/transparency/evidence.ts";
import { BANDS, MIN_COVERAGE } from "../../pipeline/transparency/score.ts";
import {
  NOT_RANKED,
  SCORE_BANDS,
  type PlaceScore,
} from "../../pipeline/transparency/scores-schema.ts";
import { page } from "../ui/components/frame.ts";
import { pageIntro, prose, section } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date, fiscalYear } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { NATIONAL_PATH } from "./findings-card.ts";
import { findingsPath } from "./findings-words.ts";
import { cities, states, type SiteData } from "./data.ts";
import type { RenderedPage } from "./place.ts";
import type { TransparencyData } from "./transparency-data.ts";
import {
  correctionsNote,
  miniBar,
  statePath,
  statesByFips,
  TRANSPARENCY_CSS_PATH,
} from "./transparency-parts.ts";
import { renderTransparencyState } from "./transparency-state.ts";
import { bandLabel, DRAFT_NOTE, NOT_CHECKED, ordinal, scoreText } from "./transparency-words.ts";

/** Plain code-unit order, so the list never depends on the machine's locale. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const BAR_CATEGORIES = CATEGORIES.filter((c) => c.bar);

function mapValues(data: SiteData, t: TransparencyData): Record<string, MapValue> {
  const byFips = statesByFips(data);
  const values: Record<string, MapValue> = {};
  for (const s of US_MAP_PLACES) {
    const p = t.scores.places.find((x) => x.fips === s.fips);
    const file = byFips.get(s.fips);
    const href = file === undefined ? "/transparency/" : `/${statePath(file)}/`;
    if (p === undefined || p.score === null) {
      values[s.fips] = { bucket: null, label: NOT_CHECKED, href };
      continue;
    }
    if (p.band === null) {
      values[s.fips] = {
        bucket: null,
        label: `${scoreText(p.score)} of 100 so far, ${bandLabel(p).toLowerCase()}`,
        href,
      };
      continue;
    }
    values[s.fips] = {
      bucket: p.band,
      label: `${scoreText(p.score)} of 100, ${bandLabel(p).toLowerCase()}`,
      href,
      sortValue: p.score,
    };
  }
  return values;
}

function map(data: SiteData, t: TransparencyData): string {
  const ranks: Record<string, string> = {};
  for (const p of t.scores.places) ranks[p.fips] = p.rank === null ? NOT_RANKED : ordinal(p.rank);
  return usMap({
    id: "transparency-map",
    title: "Transparency score, out of 100",
    description:
      "The share of the available points each state earned for what it publishes. Tap a state for every criterion, its value and a link to the official page.",
    values: mapValues(data, t),
    legend: {
      title: "Score, out of 100",
      buckets: SCORE_BANDS.map((b) => `${b.label}: ${b.range}`),
      noData: NOT_RANKED,
    },
    valueLabel: "Score",
    secondary: { label: "Rank", values: ranks },
    level: 2,
  });
}

const byRank = (a: PlaceScore, b: PlaceScore): number =>
  (a.rank ?? Infinity) - (b.rank ?? Infinity) || (b.score ?? -1) - (a.score ?? -1);

function rankedList(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const ties = new Map<number, number>();
  for (const p of t.scores.places)
    if (p.rank !== null) ties.set(p.rank, (ties.get(p.rank) ?? 0) + 1);
  const rows = [...t.scores.places]
    .sort(byRank)
    .map((p) => {
      const file = byFips.get(p.fips);
      if (file === undefined) return "";
      const rank =
        p.rank === null
          ? `<span class="muted">–</span>`
          : `${(ties.get(p.rank) ?? 0) > 1 ? `<span aria-hidden="true">=</span><span class="sr">tied </span>` : ""}${p.rank}`;
      const bars = BAR_CATEGORIES.map((c) => {
        const cat = p.categories.find((x) => x.id === c.id);
        return `<td>${miniBar(cat?.score ?? null, c.name)}</td>`;
      }).join("");
      const score = p.score === null ? "–" : scoreText(p.score);
      return `<tr><td class="tr-rank">${rank}</td><th scope="row"><a href="/${esc(statePath(file))}/">${esc(file.place.name)}</a><span class="tr-band">${esc(bandLabel(p))}</span></th><td class="tr-score">${score}</td>${bars}<td class="tr-coverage">${p.known} of 16</td></tr>`;
    })
    .join("\n");
  const heads = BAR_CATEGORIES.map((c) => `<th scope="col">${esc(c.name)}</th>`).join("");
  return section({
    id: "ranking",
    title: "Every state, ranked",
    intro:
      "Highest score first; equal scores share a rank (=). Each bar is the share of points earned in that category, out of 100. Evidence counts the criteria we could check.",
    body: `<div class="tr-table-wrap" tabindex="0" role="region" aria-label="States ranked by transparency score"><table class="tr-table">
<caption class="sr">States ranked by transparency score, with the share of points in each category</caption>
<thead><tr><th scope="col">Rank</th><th scope="col">State</th><th scope="col">Score</th>${heads}<th scope="col">Evidence</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`,
  });
}

function citiesTable(data: SiteData, t: TransparencyData): string {
  const stateCode = new Map(states(data).map((s) => [s.place.id, s.place.slug]));
  const stateName = new Map(states(data).map((s) => [s.place.id, s.place.name]));
  const rows = cities(data)
    .map((c) => ({ c, code: stateCode.get(c.place.stateId ?? "") ?? "" }))
    .sort((a, b) => cmp(a.c.place.name, b.c.place.name) || cmp(a.code, b.code))
    .map(({ c, code }) => {
      const audit = latestCityAudit(t.fac, c.place.name, code);
      const where = esc(stateName.get(c.place.stateId ?? "") ?? "");
      const name = `<a href="/${esc(c.place.slug)}/">${esc(c.place.name)}</a><span class="tr-band">${where}</span>`;
      if (audit === undefined)
        return `<tr><th scope="row">${name}</th><td colspan="3" class="muted">No single audit found in the Federal Audit Clearinghouse</td></tr>`;
      const status = audit.nextAuditOverdueNotFiled
        ? "Next audit overdue"
        : audit.onTime
          ? "On time"
          : "Late";
      return `<tr><th scope="row">${name}</th><td>${esc(fiscalYear(Number(audit.fyEnd.slice(0, 4)), c.place.fiscalYear))}</td><td class="tr-score"><a href="${esc(audit.url)}">${audit.days}<span class="sr"> days, Federal Audit Clearinghouse record</span></a></td><td>${status}</td></tr>`;
    })
    .join("\n");
  return section({
    id: "cities",
    title: "Cities: federal single audits",
    intro:
      "Each city government's latest single audit of its federal awards, from the Federal Audit Clearinghouse. Federal rules require it within nine months of the fiscal year's end, about 270 days. Cities aren't scored on the other criteria yet.",
    body: `<div class="tr-table-wrap" tabindex="0" role="region" aria-label="Cities' federal single audits"><table class="tr-table tr-table--cities">
<caption class="sr">Each city's latest federal single audit: fiscal year, days from year end to acceptance, and whether it met the deadline</caption>
<thead><tr><th scope="col">City</th><th scope="col">Audit of</th><th scope="col">Days after year end</th><th scope="col">Deadline</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="block-note">${icon("info", "icon")}<span>This table is about when each audit was filed. For what the audits found, see <a href="/${NATIONAL_PATH}/">what auditors found in every state and city</a>.</span></p>`,
  });
}

function howWeScore(): string {
  const bands = SCORE_BANDS.map((b) => `<li><strong>${esc(b.label)}:</strong> ${esc(b.range)}</li>`)
    .reverse()
    .join("");
  const groups = CATEGORIES.map(
    (c) =>
      `<li><strong>${esc(c.name)}:</strong> ${c.criteria.map((n) => esc(CRITERIA[n - 1]?.name.toLowerCase() ?? "")).join("; ")}.</li>`,
  ).join("");
  return section({
    id: "how",
    title: "How we score",
    body: prose(`
<p>We score what each state government publishes about its money, not how much it spends or whether its choices are good. Each of 16 criteria is worth one point:</p>
<ul>
<li><strong>Yes</strong> earns 1 point, <strong>partly</strong> earns ½, and <strong>no</strong> earns 0.</li>
<li><strong>How current the payment data is:</strong> within ${BANDS[3].full} days earns 1 point, within ${BANDS[3].half} days ½.</li>
<li><strong>Years of payment history:</strong> ${BANDS[4].full} years or more earns 1 point, ${BANDS[4].half} to ${BANDS[4].full - 1} years ½.</li>
<li><strong>Days to the audited annual financial report:</strong> within ${BANDS[8].full} days, the Government Finance Officers Association's standard, earns 1 point; within ${BANDS[8].half} days ½.</li>
<li><strong>Federal single audit:</strong> on time earns 1 point. Late but within ${BANDS[11].half} days of the year's end earns ½, unless the next audit is already overdue.</li>
</ul>
<p>The score is the points earned divided by the points possible, out of 100. Criteria we couldn't confirm are left out of both, so a state isn't marked down for our gaps. Because unknowns don't count against a state, a score from only a few criteria could look better or worse than the state really is. So a state needs evidence for at least ${MIN_COVERAGE * 100}% of the criteria (${Math.ceil(MIN_COVERAGE * 16)} of 16) to be ranked. Below that it still shows its score and evidence, marked "${NOT_RANKED.toLowerCase()}".</p>
<p>Some values for criteria 13 to 16 come from the Volcker Alliance's assessment of fiscal 2019. They are older than our own checks, so each counts half as much until we check the state's own pages.</p>
<p>The bands are fixed score ranges, so one state's evidence never moves another state's band:</p>
<ul>${bands}</ul>
<p>The criteria fall into these groups. The bars in the ranked list show the first four; open data counts in the score too.</p>
<ul>${groups}</ul>
<p>Several people checked states at the same time, so we apply one rule per criterion to all of them and log every change with its reason. The criteria, the rules and the change log are in the <a href="https://github.com/isaacmyos/money-ledger/blob/main/docs/transparency-criteria.md">project's repository</a>.</p>
`),
  });
}

function couldntCheck(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const name = (fips: string): string => byFips.get(fips)?.place.name ?? fips;
  const unknown = CRITERIA.map((c) => {
    const where = [...t.evidence]
      .filter(([, list]) => list[c.id - 1]?.value === "unknown")
      .map(([fips]) => name(fips))
      .sort();
    return where.length === 0
      ? ""
      : `<li><strong>${esc(c.name)}:</strong> ${esc(where.join(", "))}.</li>`;
  }).join("");
  const stamped = [...t.evidence]
    .filter(([, list]) => list[2]?.flags?.includes("updated-stamp") === true)
    .map(([fips]) => name(fips))
    .sort();
  const volcker = [...t.scores.places].filter((p) => p.criteria.some((c) => c.weight < 1)).length;
  const short = t.scores.places.filter((p) => p.rank === null).map((p) => name(p.fips));
  const dcGap = [13, 14, 15, 16].some((n) => t.evidence.get("11")?.[n - 1]?.value === "unknown");
  return section({
    id: "gaps",
    title: "What we couldn't check",
    body: prose(`
<p>Where a page didn't load, blocked our browser or didn't say, we record "${NOT_CHECKED.toLowerCase()}" rather than guess:</p>
<ul>${unknown}</ul>
<p>For how current the payment data is, these states' pages show only a "last updated" date or an update schedule, not the latest date the data covers, so the number of days may be smaller than the real lag: ${esc(stamped.join(", "))}.</p>
<p>For ${volcker} states, at least one of criteria 13 to 16 rests on the Volcker Alliance's fiscal 2019 assessment rather than our own check.</p>
<p>${short.length === 0 ? `Every state and DC has evidence for enough criteria to be ranked.` : `Not ranked yet, until we can check more criteria: ${esc(short.join(", "))}. Their scores and evidence are on their pages.`}${dcGap ? " The Volcker Alliance assessed the 50 states, not the District of Columbia, so DC's criteria 13 to 16 wait for our own check." : ""}</p>
`),
  });
}

function renderIndex(data: SiteData, t: TransparencyData): string {
  const body = `${pageIntro({
    context: "Transparency",
    title: "What each state publishes about its money",
    lede: "We check 16 things every state government and DC can publish about its spending, budgets, audits and debt, and score what each publishes, never how much it spends.",
  })}
<p class="tr-draft">${esc(DRAFT_NOTE)}</p>
${map(data, t)}
${rankedList(data, t)}
${citiesTable(data, t)}
${howWeScore()}
${couldntCheck(data, t)}
${correctionsNote()}`;
  return page({
    title: "Transparency",
    description:
      "What each state government publishes about its money, scored on 16 criteria, with every value linked to the official page that shows it.",
    body,
    current: "transparency",
    cssHref: TRANSPARENCY_CSS_PATH,
    stamp: dataStamp({
      through: date(t.scores.checkedTo),
      updated: t.scores.checkedTo,
      href: "#gaps",
    }),
  });
}

/** /transparency/ and one page per state. */
export function renderTransparency(data: SiteData, t: TransparencyData): RenderedPage[] {
  const byFips = statesByFips(data);
  return [
    { path: "transparency", html: renderIndex(data, t) },
    ...t.scores.places.flatMap((p) => {
      const file = byFips.get(p.fips);
      const evidence = t.evidence.get(p.fips);
      if (file === undefined || evidence === undefined) return [];
      const audits = data.findings.byPlace.get(file.place.id)?.audits.length ?? 0;
      const findings = audits === 0 ? undefined : `/${findingsPath(file.place.slug)}/`;
      return [
        {
          path: statePath(file),
          html: renderTransparencyState(t, file, p, evidence, findings),
        },
      ];
    }),
  ];
}
