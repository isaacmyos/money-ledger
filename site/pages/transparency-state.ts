// /transparency/<state>/: every criterion for one state, with its value in words, the points it
// earned, a plain note, a link to the exact page that shows it and the date we checked.
import { latestStateAudit } from "../../pipeline/transparency/audits.ts";
import {
  CATEGORIES,
  criterion,
  isVolcker,
  type Evidence,
} from "../../pipeline/transparency/evidence.ts";
import type { PlaceScore } from "../../pipeline/transparency/scores-schema.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { page } from "../ui/components/frame.ts";
import { linkList, pageIntro, section } from "../ui/components/layout.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date } from "../ui/format.ts";
import { cx, esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { TransparencyData } from "./transparency-data.ts";
import { correctionsNote, miniBar, TRANSPARENCY_CSS_PATH } from "./transparency-parts.ts";
import {
  bandLabel,
  DRAFT_NOTE,
  NOT_CHECKED,
  rankWords,
  pointsWords,
  receiptWords,
  scoreText,
  subject,
  valueWords,
} from "./transparency-words.ts";

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function lede(
  name: string,
  p: PlaceScore,
  ranked: number,
  all: readonly { rank: number | null }[],
): string {
  const who = subject(name);
  const evidence = `We found evidence for ${p.known} of the 16 criteria.`;
  if (p.score === null) return `We couldn't confirm any criterion for ${who} yet.`;
  if (p.rank === null)
    return `${capital(who)} scores ${scoreText(p.score)} of 100 on what we could check. Not ranked yet: we checked ${p.known} of 16 criteria. Criteria we couldn't confirm are left out rather than counted against ${who}, so we rank a place once we've checked at least 14.`;
  return `${capital(who)} scores ${scoreText(p.score)} of 100 (${bandLabel(p).toLowerCase()}) for what its government publishes about its money, ranked ${rankWords(p.rank, all)} of ${ranked}. ${evidence}`;
}

function summary(p: PlaceScore): string {
  const rows = CATEGORIES.map((c) => {
    const cat = p.categories.find((x) => x.id === c.id);
    return `<li class="tr-cat"><a class="tr-cat-name" href="#${esc(c.id)}">${esc(c.name)}</a>${miniBar(cat?.score ?? null, c.name)}<span class="tr-cat-known">${cat?.known ?? 0} of ${c.criteria.length} checked</span></li>`;
  }).join("");
  return `<section class="block" aria-labelledby="tr-summary-title"><header class="block-head"><h2 class="block-title" id="tr-summary-title">By category</h2><p class="block-sub">Share of points earned in each group, out of 100.</p></header><ul class="tr-cats">${rows}</ul></section>`;
}

function item(e: Evidence, points: number | null, data: TransparencyData, fips: string): string {
  const c = criterion(e.criterion);
  const audit = e.criterion === 11 ? latestStateAudit(data.fac, fips) : undefined;
  const unknown = e.value === "unknown";
  const stale = isVolcker(e)
    ? `<p class="tr-flag">${icon("info", "icon")}<span>From the Volcker Alliance's assessment of fiscal 2019, so it counts half until we check the state's own pages.</span></p>`
    : "";
  const stamp =
    e.flags?.includes("updated-stamp") === true
      ? `<p class="tr-flag">${icon("info", "icon")}<span>Counted from a "last updated" date or stated schedule; the page didn't show the latest date the data covers.</span></p>`
      : "";
  const receipt =
    e.url === ""
      ? ""
      : `<a href="${esc(e.url)}">${esc(receiptWords(e))}${icon("external", "icon")}</a><span aria-hidden="true"> · </span>`;
  return `<li class="${cx("tr-item", unknown && "tr-item--unknown")}">
<div class="tr-item-head"><h3 class="tr-item-title"><span class="tr-item-num">${e.criterion}.</span> ${esc(c.name)}</h3><p class="tr-item-value"><strong>${esc(valueWords(e, audit))}</strong><span class="tr-item-points">${esc(pointsWords(points))}</span></p></div>
<p class="tr-item-note">${esc(e.note)}</p>${stale}${stamp}
<p class="tr-item-receipt">${receipt}<span>Checked <time datetime="${esc(e.checked)}">${esc(date(e.checked))}</time></span></p>
</li>`;
}

export function renderTransparencyState(
  t: TransparencyData,
  file: PlaceFile,
  p: PlaceScore,
  evidence: readonly Evidence[],
  /** The state's findings page, when it has audits there. */
  findingsHref?: string,
): string {
  const name = file.place.name;
  const points = new Map(p.criteria.map((c) => [c.criterion, c.points]));
  const groups = CATEGORIES.map((c) => {
    const cat = p.categories.find((x) => x.id === c.id);
    const items = c.criteria
      .map((n) => evidence[n - 1])
      .filter((e): e is Evidence => e !== undefined)
      .map((e) => item(e, points.get(e.criterion) ?? null, t, file.place.id))
      .join("\n");
    const intro =
      cat?.score === null || cat === undefined
        ? `${NOT_CHECKED} any of these yet.`
        : `${Math.round(cat.score)} of 100 points in this group.`;
    return section({
      id: c.id,
      title: c.name,
      intro,
      body: `<ol class="tr-items">${items}</ol>`,
    });
  }).join("\n");
  const links = linkList({
    items: [
      { label: `${name}'s revenue, spending and debt`, href: `/${file.place.slug}/` },
      ...(findingsHref === undefined
        ? []
        : [{ label: `What auditors found in ${name}'s federal programs`, href: findingsHref }]),
      { label: "Every state's transparency score", href: "/transparency/" },
      { label: "How we score", href: "/transparency/#how" },
    ],
    label: "More",
  });
  const body = `${pageIntro({ context: "Transparency", title: name, lede: lede(name, p, t.scores.rankedCount, t.scores.places) })}
<p class="tr-draft">${esc(DRAFT_NOTE)}</p>
${summary(p)}
${groups}
<section class="section" aria-label="More">${links}</section>
${correctionsNote()}`;
  return page({
    title: `${name}: transparency`,
    description: `What ${name}'s government publishes about its money: 16 criteria, each with its value, a note and a link to the official page.`,
    body,
    current: "transparency",
    cssHref: TRANSPARENCY_CSS_PATH,
    stamp: dataStamp({ through: date(t.scores.checkedTo), updated: t.scores.checkedTo }),
  });
}
