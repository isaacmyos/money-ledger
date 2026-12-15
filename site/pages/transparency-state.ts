// /transparency/<state>/: every criterion for one state, with its value in words, the points it
// earned (once scores are published), a plain note, a link to the exact page that shows it and
// the date we checked.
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
import { goDeeper } from "../ui/components/go-deeper.ts";
import { deepLinkFor } from "./deep-links.ts";
import { linkList, pageIntro } from "../ui/components/layout.ts";
import { dataStamp } from "../ui/components/stamp.ts";
import { date } from "../ui/format.ts";
import { cx, esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import { noteHtml } from "../ui/words.ts";
import type { TransparencyData } from "./transparency-data.ts";
import {
  correctionsNote,
  evidenceFirst,
  miniBar,
  TRANSPARENCY_CSS_PATH,
} from "./transparency-parts.ts";
import { capitalFirst, possessive, possessiveName } from "./names.ts";
import {
  answeredWords,
  bandLabel,
  NOT_CHECKED,
  ofWords,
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
  t: TransparencyData,
  evidence: readonly Evidence[],
): string {
  const who = subject(name);
  const answered = `${answeredWords(evidence)} Each answer links to its source.`;
  if (p.score === null) return `We couldn't confirm any criterion for ${who} yet.`;
  if (!t.publishScores)
    return `What ${possessive(who)} government publishes about its money. ${answeredWords(evidence)}`;
  const ranked = t.scores.rankedCount;
  const all = t.scores.places;
  if (p.rank === null)
    return `${capital(who)} scores ${scoreText(p.score)} of 100 on what we could check. Not ranked yet: we checked ${p.known} of 16 criteria. Criteria we couldn't confirm are left out rather than counted against ${who}, so we rank a place once we've checked at least 14.`;
  return `${capital(who)} scores ${scoreText(p.score)} of 100 (${bandLabel(p).toLowerCase()}) for what its government publishes about its money, ranked ${rankWords(p.rank, all)} of ${ranked}. ${answered}`;
}

/** The categories as one row of chips, each a jump link to its group: name and how much we checked. */
function summary(p: PlaceScore, publish: boolean): string {
  const chips = CATEGORIES.map((c) => {
    const cat = p.categories.find((x) => x.id === c.id);
    const known = `<span class="tr-cat-known">${ofWords(cat?.known ?? 0, c.criteria.length)}<span class="sr"> checked</span></span>`;
    const bar = publish
      ? miniBar(cat?.score ?? null, c.name, { known: cat?.known ?? 0, total: c.criteria.length })
      : known;
    return `<li><a class="tr-cat" href="#${esc(c.id)}"><span class="tr-cat-name">${esc(c.name)}</span>${bar}</a></li>`;
  }).join("");
  return `<nav class="tr-cats-nav" aria-labelledby="tr-summary-title"><h2 class="sr" id="tr-summary-title">By category${publish ? "" : ", with how many of each group's criteria we could check"}</h2><ul class="tr-cats">${chips}</ul></nav>`;
}

/** The check date most rows share, said once in the page head; a row on another day says its own. */
function commonCheck(evidence: readonly Evidence[]): string | null {
  const counts = new Map<string, number>();
  for (const e of evidence)
    if (!isVolcker(e) && !(e.value === "unknown" && e.url === ""))
      counts.set(e.checked, (counts.get(e.checked) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0]?.[0] ?? null;
}

/** The answer's tone, for its badge: the words always say it too. */
function tone(e: Evidence): string {
  if (e.value === "unknown") return "none";
  if (typeof e.value === "number") return "figure";
  return e.value === "yes" ? "yes" : e.value === "partial" ? "partly" : "no";
}

/** Notes longer than this fold to two lines on screen, with "Show the full note". */
const LONG_NOTE = 170;

function item(
  e: Evidence,
  points: number | null,
  data: TransparencyData,
  fips: string,
  common: string | null,
  auditNote?: string,
): string {
  const c = criterion(e.criterion);
  const audit = e.criterion === 11 ? latestStateAudit(data.fac, fips) : undefined;
  const unknown = e.value === "unknown";
  const volcker = isVolcker(e);
  // When the note already has our own check of the state's pages, the line under it says whose the
  // answer is rather than that we haven't checked (review states-c 4).
  const ownCheck = e.ownCheck !== undefined;
  const own =
    e.ownCheck === undefined
      ? ""
      : `<p class="tr-item-note tr-own-check">${noteHtml(e.ownCheck)}</p>`;
  const stale = volcker
    ? `<p class="tr-flag">${icon("info", "icon")}<span>${
        ownCheck
          ? `The answer is still the Volcker Alliance's, from fiscal 2019: our own look at the state's pages, above, didn't settle it${data.publishScores ? ", so it counts half" : ""}.`
          : data.publishScores
            ? "Older than our own checks, so it counts half until we check the state's own pages."
            : "Older than our own checks; we haven't checked the state's own pages for this yet."
      }</span></p>`
    : "";
  // Shown unless the criterion's own note already says whose audit it is.
  const partial =
    e.criterion === 11 && auditNote !== undefined && !/\bfile (their own|separate)\b/.test(e.note)
      ? `<p class="tr-flag">${icon("info", "icon")}<span>${esc(auditNote)}</span></p>`
      : "";
  const stamp =
    e.flags?.includes("updated-stamp") === true
      ? `<p class="tr-flag">${icon("info", "icon")}<span>Counted from a "last updated" date or stated schedule; the page didn't show the latest date the data covers.</span></p>`
      : "";
  const receipt =
    e.url === ""
      ? ""
      : `<a href="${esc(e.url)}">${esc(receiptWords(e))}${icon("external", "icon")}</a><span aria-hidden="true"> · </span>`;
  // The page head says the date most rows share; a row says it only when it differs.
  const dated = !volcker && !(unknown && e.url === "");
  const pointsHtml = data.publishScores
    ? `<span class="tr-item-points">${esc(pointsWords(points))}</span>`
    : "";
  // A Volcker value is from fiscal 2019 whatever day we read it, so it carries its report, not a
  // check date that would read as if it were checked today (review M9).
  // An unanswered criterion with nothing to link was not checked, so it carries no check date.
  const when = volcker
    ? "<span>From the Volcker Alliance's 2021 report (fiscal 2019)</span>"
    : !dated || e.checked === common
      ? ""
      : `<span>Checked <time datetime="${esc(e.checked)}">${esc(date(e.checked))}</time></span>`;
  // A long note shows two lines until the reader asks for the rest: a checkbox, so no script.
  // Its label leads the row's source line.
  const id = `tr-note-${e.criterion}`;
  const long = e.note.length > LONG_NOTE;
  const more = long ? `<input class="tr-more" type="checkbox" id="${id}">` : "";
  const moreLabel = long
    ? `<label class="tr-more-label" for="${id}">Show the full note</label>`
    : "";
  const meta = [
    moreLabel,
    receipt.replace(/<span aria-hidden="true"> · <\/span>$/, ""),
    when,
  ].filter((x) => x !== "");
  const foot =
    meta.length === 0
      ? ""
      : `<p class="tr-item-receipt">${meta.join('<span aria-hidden="true">·</span>')}</p>`;
  return `<li class="${cx("tr-item", unknown && "tr-item--unknown")}" id="c${e.criterion}"${dated ? ` data-checked="${esc(e.checked)}"` : ""}>
<div class="tr-item-head"><h3 class="tr-item-title">${esc(c.name)}</h3><p class="tr-item-value"><strong class="tr-badge tr-badge--${tone(e)}">${esc(valueWords(e, audit))}</strong>${pointsHtml}</p></div>
${more}<p class="${cx("tr-item-note", long && "tr-item-note--long")}">${noteHtml(e.note)}</p>${own}${stale}${partial}${stamp}
${foot}
</li>`;
}

export function renderTransparencyState(
  t: TransparencyData,
  file: PlaceFile,
  p: PlaceScore,
  evidence: readonly Evidence[],
  /** The state's findings page, when it has audits there. */
  findingsHref?: string,
  /** The findings note, when the state's single audit is one department's (Hawaii). */
  auditNote?: string,
  /** Trusted HTML: the state's tab bar, with Transparency current (redesign D4). */
  tabs?: string,
): string {
  const name = file.place.name;
  const points = new Map(p.criteria.map((c) => [c.criterion, c.points]));
  const common = commonCheck(evidence);
  const groups = CATEGORIES.map((c) => {
    const cat = p.categories.find((x) => x.id === c.id);
    const items = c.criteria
      .map((n) => evidence[n - 1])
      .filter((e): e is Evidence => e !== undefined)
      .map((e) => item(e, points.get(e.criterion) ?? null, t, file.place.id, common, auditNote))
      .join("\n");
    const intro =
      cat === undefined || cat.known === 0
        ? `${NOT_CHECKED} any of these yet.`
        : !t.publishScores || cat.score === null
          ? `${ofWords(cat.known, c.criteria.length)} checked`
          : `${Math.round(cat.score)} of 100 points in this group, from ${ofWords(cat.known, c.criteria.length)} checked.`;
    return `<section class="tr-group" id="${esc(c.id)}" aria-labelledby="${esc(c.id)}-title"><header class="tr-group-head"><h2 class="tr-group-title" id="${esc(c.id)}-title">${esc(c.name)}</h2><p class="tr-group-sub">${esc(intro)}</p></header><ol class="tr-items">${items}</ol></section>`;
  }).join("\n");
  const links = linkList({
    items: [
      {
        label: `${capitalFirst(possessiveName(name))} revenue, spending and debt`,
        href: `/${file.place.slug}/`,
      },
      ...(findingsHref === undefined
        ? []
        : [
            {
              label: `What auditors found in ${possessiveName(name)} federal programs`,
              href: findingsHref,
            },
          ]),
      t.publishScores
        ? { label: "Every state's transparency score", href: "/transparency/" }
        : { label: "Every state's evidence", href: "/transparency/" },
      t.publishScores
        ? { label: "How we score", href: "/transparency/#how" }
        : { label: "The criteria, and how scoring will work", href: "/transparency/#how" },
    ],
    label: "More",
  });
  const deep = deepLinkFor(file.place.id);
  const deeper =
    deep?.transparency === undefined
      ? ""
      : goDeeper({ name: deep.name, href: deep.href, line: deep.transparency, level: 2 });
  const body = `${pageIntro({ context: "Transparency", title: name, lede: lede(name, p, t, evidence) })}
${t.publishScores ? "" : evidenceFirst()}
${common === null ? "" : `<p class="tr-checked">Every answer checked <time datetime="${esc(common)}">${esc(date(common))}</time>, unless its row says otherwise.</p>`}
${summary(p, t.publishScores)}
<div class="tr-groups">${groups}</div>
${deeper}
<section class="section" aria-label="More">${links}</section>
${correctionsNote()}`;
  return page({
    tabs,
    title: `${name}: transparency`,
    description: `What ${possessiveName(name)} government publishes about its money: 16 criteria, each with its value, a note and a link to its source.`,
    body,
    current: "places",
    cssHref: TRANSPARENCY_CSS_PATH,
    stamp: dataStamp({ through: date(t.scores.checkedTo), updated: t.scores.checkedTo }),
  });
}
