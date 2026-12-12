// /transparency/: what each state publishes about its money, on 16 criteria. One sentence, a short
// summary of the method and the map first; then every state, cities' single audits, the method,
// and what we couldn't check. Each state has its own page of evidence (transparency-state.ts).
// Until the criteria are approved (PUBLISH_TRANSPARENCY_SCORES), no page shows a score, rank or
// band: the map shows how much we could check, and states are listed by name.
import { placeScopes, placeTabs } from "./tabs.ts";
import { latestCityAudit } from "../../pipeline/transparency/audits.ts";
import { CATEGORIES, CRITERIA } from "../../pipeline/transparency/evidence.ts";
import { BANDS, MIN_COVERAGE } from "../../pipeline/transparency/score.ts";
import {
  NOT_RANKED,
  SCORE_BANDS,
  type PlaceScore,
} from "../../pipeline/transparency/scores-schema.ts";
import { REPO_URL } from "../repo.ts";
import { page } from "../ui/components/frame.ts";
import { pageIntro, prose, section } from "../ui/components/layout.ts";
import { usMap, US_MAP_PLACES, type MapValue } from "../ui/components/map.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date, fiscalYear } from "../ui/format.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { NATIONAL_PATH } from "./findings-card.ts";
import { findingsPath, partOfGovernment } from "./findings-words.ts";
import { cities, states, type SiteData } from "./data.ts";
import type { RenderedPage } from "./place.ts";
import type { TransparencyData } from "./transparency-data.ts";
import {
  correctionsNote,
  evidenceFirst,
  miniBar,
  statePath,
  statesByFips,
  TRANSPARENCY_CSS_PATH,
} from "./transparency-parts.ts";
import { renderTransparencyState } from "./transparency-state.ts";
import { bandLabel, NOT_CHECKED, ofWords, ordinal, scoreText } from "./transparency-words.ts";

/** Plain code-unit order, so the list never depends on the machine's locale. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const BAR_CATEGORIES = CATEGORIES.filter((c) => c.bar);
const MIN_KNOWN = Math.ceil(MIN_COVERAGE * CRITERIA.length);

function scoreValues(data: SiteData, t: TransparencyData): Record<string, MapValue> {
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

function scoreMap(data: SiteData, t: TransparencyData): string {
  const ranks: Record<string, string> = {};
  for (const p of t.scores.places) ranks[p.fips] = p.rank === null ? NOT_RANKED : ordinal(p.rank);
  return usMap({
    id: "transparency-map",
    title: "Transparency score, out of 100",
    description:
      "The share of the available points each state earned for what it publishes. Tap a state for every criterion, its value and a link to the official page.",
    values: scoreValues(data, t),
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

/** Groups for the evidence map: how many of the 16 criteria we could check. */
const COVERAGE_GROUPS = [
  `Fewer than ${MIN_KNOWN} of 16`,
  `${MIN_KNOWN} or ${MIN_KNOWN + 1} of 16`,
  "All 16",
];
const coverageGroup = (known: number): number =>
  known >= CRITERIA.length ? 2 : known >= MIN_KNOWN ? 1 : 0;

/**
 * While scores aren't published, the map shows how far our checking has got, which is about our
 * work, not the state's. It says so, and its list sorts by "most checked", never "highest".
 */
function coverageMap(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const values: Record<string, MapValue> = {};
  for (const s of US_MAP_PLACES) {
    const p = t.scores.places.find((x) => x.fips === s.fips);
    const file = byFips.get(s.fips);
    const href = file === undefined ? "/transparency/" : `/${statePath(file)}/`;
    values[s.fips] =
      p === undefined || p.known === 0
        ? { bucket: null, label: NOT_CHECKED, href }
        : {
            bucket: coverageGroup(p.known),
            label: `${ofWords(p.known, CRITERIA.length)} criteria checked`,
            href,
            sortValue: p.known,
          };
  }
  return usMap({
    id: "transparency-map",
    title: "Criteria we could check, by state",
    description:
      "How many of the 16 criteria we could confirm from official pages so far. This shows how far our checking has got, not how much a state publishes. Tap a state for its evidence.",
    values,
    legend: { title: "Criteria we could check", buckets: COVERAGE_GROUPS, noData: NOT_CHECKED },
    valueLabel: "Criteria checked",
    sortLabel: "Most checked first",
    level: 2,
  });
}

/** Three lines on what is checked and how, beside the map rather than 8,000 px below (review I4). */
function summary(t: TransparencyData): string {
  const lines = t.publishScores
    ? [
        "We score what each state publishes about its money, never how much it spends or whether its choices are good.",
        `Criteria we couldn't confirm are left out, not counted against a state, and a state needs ${MIN_KNOWN} of 16 checked to be ranked.`,
        "Some values for criteria 13 to 16 come from the Volcker Alliance's assessment of fiscal 2019, and count half.",
      ]
    : [
        "We record what each state publishes about its money, never how much it spends or whether its choices are good.",
        "Where we couldn't confirm a value from an official page, we say so rather than guess.",
        "Some values for criteria 13 to 16 come from the Volcker Alliance's assessment of fiscal 2019.",
      ];
  return `<div class="tr-summary"><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul><p class="tr-summary-links"><a href="#how">${t.publishScores ? "How we score" : "The criteria and how scoring will work"}</a><span aria-hidden="true"> · </span><a href="#gaps">What we couldn't check</a></p></div>`;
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
        return `<td>${miniBar(cat?.score ?? null, c.name, { known: cat?.known ?? 0, total: c.criteria.length })}</td>`;
      }).join("");
      const score = p.score === null ? "–" : scoreText(p.score);
      return `<tr><td class="tr-rank">${rank}</td><th scope="row"><a href="/${esc(statePath(file))}/">${esc(file.place.name)}</a><span class="tr-band">${esc(bandLabel(p))}</span></th><td class="tr-score">${score}</td>${bars}<td class="tr-coverage">${p.known} of 16</td></tr>`;
    })
    .join("\n");
  const heads = BAR_CATEGORIES.map((c) => `<th scope="col">${esc(c.name)}</th>`).join("");
  return section({
    id: "ranking",
    title: "Every state, ranked",
    intro: `Highest score first; equal scores share a rank (=). Each bar is the share of points earned in that category, out of 100; "2 of 3" says how many of its criteria we could check, and a dash means fewer than half. Evidence counts the criteria we could check.`,
    body: `<p class="block-note">${icon("info", "icon")}<span><a href="#how">How we score</a> · <a href="#gaps">What we couldn't check</a></span></p>
<p class="tr-scroll-hint" aria-hidden="true">Scroll the table sideways for each category →</p><div class="tr-table-wrap" tabindex="0" role="region" aria-label="States ranked by transparency score"><table class="tr-table">
<caption class="sr">States ranked by transparency score, with the share of points in each category</caption>
<thead><tr><th scope="col">Rank</th><th scope="col">State</th><th scope="col">Score</th>${heads}<th scope="col">Evidence</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`,
  });
}

/** Every state by name with how much we could check in each group, until scores are published. */
function evidenceList(data: SiteData, t: TransparencyData): string {
  const byFips = statesByFips(data);
  const rows = t.scores.places
    .flatMap((p) => {
      const file = byFips.get(p.fips);
      return file === undefined ? [] : [{ p, file }];
    })
    .sort((a, b) => cmp(a.file.place.name, b.file.place.name))
    .map(({ p, file }) => {
      const groups = CATEGORIES.map((c) => {
        const known = p.categories.find((x) => x.id === c.id)?.known ?? 0;
        return `<td>${ofWords(known, c.criteria.length)}</td>`;
      }).join("");
      return `<tr><th scope="row"><a href="/${esc(statePath(file))}/">${esc(file.place.name)}</a></th><td class="tr-coverage">${ofWords(p.known, CRITERIA.length)}</td>${groups}</tr>`;
    })
    .join("\n");
  const heads = CATEGORIES.map((c) => `<th scope="col">${esc(c.name)}</th>`).join("");
  return section({
    id: "evidence",
    title: "Every state's evidence",
    intro:
      "In name order. Each state's page has every criterion with what we found, a note, a link to the official page and the date we checked. The columns count the criteria we could check.",
    body: `<p class="tr-scroll-hint" aria-hidden="true">Scroll the table sideways for each group →</p><div class="tr-table-wrap" tabindex="0" role="region" aria-label="Criteria checked for each state"><table class="tr-table">
<caption class="sr">Each state and DC in name order, with how many criteria we could check, overall and in each group</caption>
<thead><tr><th scope="col">State</th><th scope="col">Checked</th>${heads}</tr></thead>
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
      const year = Number(audit.fyEnd.slice(0, 4));
      // With the next audit overdue, the days column is still about the audit that was filed,
      // so it says whether that one was late, and the deadline cell names the overdue one (M10).
      const status = audit.nextAuditOverdueNotFiled
        ? `Next audit overdue<span class="tr-band">${esc(capitalized(fiscalYear(year + 1, c.place.fiscalYear)))} audit overdue</span>`
        : audit.onTime
          ? "On time"
          : "Late";
      const days = audit.nextAuditOverdueNotFiled
        ? `${audit.days} days (${audit.onTime ? "on time" : "late"})`
        : String(audit.days);
      return `<tr><th scope="row">${name}</th><td>${esc(fiscalYear(year, c.place.fiscalYear))}</td><td class="tr-score"><a href="${esc(audit.url)}">${days}<span class="sr"> after year end, Federal Audit Clearinghouse record</span></a></td><td>${status}</td></tr>`;
    })
    .join("\n");
  return section({
    id: "cities",
    title: "Cities: federal single audits",
    intro:
      "Each city government's latest single audit of its federal awards, from the Federal Audit Clearinghouse. Federal rules require it within nine months of the fiscal year's end, about 270 days. Where the next audit is already overdue, the days are still those of the latest audit filed.",
    body: `<div class="tr-table-wrap" tabindex="0" role="region" aria-label="Cities' federal single audits"><table class="tr-table tr-table--cities">
<caption class="sr">Each city's latest federal single audit: fiscal year, days from year end to acceptance, and whether it met the deadline</caption>
<thead><tr><th scope="col">City</th><th scope="col">Audit of</th><th scope="col">Days after year end</th><th scope="col">Deadline</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="block-note">${icon("info", "icon")}<span>This table is about when each audit was filed. For what the audits found, see <a href="/${NATIONAL_PATH}/">what auditors found in every state and city</a>.</span></p>`,
  });
}

const capitalized = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function criteriaList(): string {
  const groups = CATEGORIES.map(
    (c) =>
      `<li><strong>${esc(c.name)}:</strong><ol class="tr-criteria">${c.criteria.map((n) => `<li value="${n}">${esc(CRITERIA[n - 1]?.name ?? "")}</li>`).join("")}</ol></li>`,
  ).join("");
  return `<ul>${groups}</ul>`;
}

const POINT_RULES = `<li><strong>Yes</strong> earns 1 point, <strong>partly</strong> earns ½, and <strong>no</strong> earns 0.</li>
<li><strong>How current the payment data is:</strong> within ${BANDS[3].full} days earns 1 point, within ${BANDS[3].half} days ½.</li>
<li><strong>Years of payment history:</strong> ${BANDS[4].full} years or more earns 1 point, ${BANDS[4].half} to ${BANDS[4].full - 1} years ½.</li>
<li><strong>Days to the audited annual financial report:</strong> within ${BANDS[8].full} days, the Government Finance Officers Association's standard, earns 1 point; within ${BANDS[8].half} days ½.</li>
<li><strong>Federal single audit:</strong> on time earns 1 point. Late but within ${BANDS[11].half} days of the year's end earns ½, unless the next audit is already overdue.</li>`;

const CHANGE_LOG = `<p>Several people checked states at the same time, so we apply one rule per criterion to all of them and log every change with its reason. The criteria, the rules and the change log are in the <a href="${REPO_URL}/blob/main/docs/transparency-criteria.md">project's repository</a>.</p>`;

function howWeScore(): string {
  const bands = SCORE_BANDS.map((b) => `<li><strong>${esc(b.label)}:</strong> ${esc(b.range)}</li>`)
    .reverse()
    .join("");
  return section({
    id: "how",
    title: "How we score",
    body: prose(`
<p>We score what each state government publishes about its money, not how much it spends or whether its choices are good. Each of 16 criteria is worth one point:</p>
<ul>${POINT_RULES}</ul>
<p>The score is the points earned divided by the points possible, out of 100. Criteria we couldn't confirm are left out of both, so a state isn't marked down for our gaps. Because unknowns don't count against a state, a score from only a few criteria could look better or worse than the state really is. So a state needs evidence for at least ${MIN_COVERAGE * 100}% of the criteria (${MIN_KNOWN} of 16) to be ranked. Below that it still shows its score and evidence, marked "${NOT_RANKED.toLowerCase()}".</p>
<p>Some values for criteria 13 to 16 come from the Volcker Alliance's assessment of fiscal 2019. They are older than our own checks, so each counts half as much until we check the state's own pages.</p>
<p>The bands are fixed score ranges, so one state's evidence never moves another state's band:</p>
<ul>${bands}</ul>
<p>The criteria fall into these groups. The bars in the ranked list show the first four; open data counts in the score too.</p>
${criteriaList()}
${CHANGE_LOG}
`),
  });
}

/** The criteria and the method, in the future tense, while scores aren't published. */
function howScoringWillWork(): string {
  return section({
    id: "how",
    title: "The criteria, and how scoring will work",
    body: prose(`
<p>We check what each state government publishes about its money, not how much it spends or whether its choices are good. These are the 16 criteria, in five groups:</p>
${criteriaList()}
<p>The criteria are a draft under review. Once they are final, each will be worth one point:</p>
<ul>${POINT_RULES}</ul>
<p>A score will be the points earned divided by the points possible. Criteria we couldn't confirm will be left out of both, so a state isn't marked down for our gaps. Values from the Volcker Alliance's assessment of fiscal 2019 are older than our own checks, so each will count half until we check the state's own pages.</p>
${CHANGE_LOG}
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
  const ranking = t.publishScores
    ? short.length === 0
      ? "Every state and DC has evidence for enough criteria to be ranked."
      : `Not ranked yet, until we can check more criteria: ${esc(short.join(", "))}. Their scores and evidence are on their pages.`
    : "";
  const dc = dcGap
    ? "The Volcker Alliance assessed the 50 states, not the District of Columbia, so DC's criteria 13 to 16 wait for our own check."
    : "";
  const last = [ranking, dc].filter((s) => s !== "").join(" ");
  return section({
    id: "gaps",
    title: "What we couldn't check",
    body: prose(`
<p>Where a page didn't load, blocked our browser or didn't say, we record "${NOT_CHECKED.toLowerCase()}" rather than guess:</p>
<ul>${unknown}</ul>
<p>For how current the payment data is, these states' pages show only a "last updated" date or an update schedule, not the latest date the data covers, so the number of days may be smaller than the real lag: ${esc(stamped.join(", "))}.</p>
<p>For ${volcker} states, at least one of criteria 13 to 16 rests on the Volcker Alliance's fiscal 2019 assessment rather than our own check.</p>
${last === "" ? "" : `<p>${last}</p>`}
`),
  });
}

function renderIndex(data: SiteData, t: TransparencyData): string {
  const lede = t.publishScores
    ? "We check 16 things every state government and DC can publish about its spending, budgets, audits and debt, and score what each publishes, never how much it spends."
    : "We check 16 things every state government and DC can publish about its spending, budgets, audits and debt, and link each to the official page that shows it.";
  const body = `${pageIntro({ context: "Transparency", title: "What each state publishes about its money", lede })}
${t.publishScores ? "" : evidenceFirst()}
${summary(t)}
${t.publishScores ? scoreMap(data, t) : coverageMap(data, t)}
${t.publishScores ? rankedList(data, t) : evidenceList(data, t)}
${citiesTable(data, t)}
${t.publishScores ? howWeScore() : howScoringWillWork()}
${couldntCheck(data, t)}
${correctionsNote()}`;
  return page({
    title: "Transparency",
    description: t.publishScores
      ? "What each state government publishes about its money, scored on 16 criteria, with every value linked to the official page that shows it."
      : "What each state government publishes about its money, on 16 criteria, with every value linked to the official page that shows it.",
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
      const placeFindings = data.findings.byPlace.get(file.place.id);
      const audits = placeFindings?.audits.length ?? 0;
      const findings = audits === 0 ? undefined : `/${findingsPath(file.place.slug)}/`;
      // When the audit is one department's (Hawaii), criterion 11 says so with the findings note.
      const latest = placeFindings?.audits[0];
      const auditNote =
        placeFindings !== undefined &&
        latest !== undefined &&
        placeFindings.note !== null &&
        partOfGovernment(placeFindings, latest)
          ? placeFindings.note
          : undefined;
      return [
        {
          path: statePath(file),
          html: renderTransparencyState(
            t,
            file,
            p,
            evidence,
            findings,
            auditNote,
            placeTabs(data, file, placeScopes(file)[0] ?? "state_and_local", "transparency"),
          ),
        },
      ];
    }),
  ];
}
