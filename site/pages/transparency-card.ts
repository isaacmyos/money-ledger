// The small transparency block on state and city pages. A state's main page shows its score (once
// scores are published; until then, how much we checked) and links to its evidence; a city page
// shows one line on its federal single audit.
import { latestCityAudit } from "../../schema/transparency-fac.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { glossaryTerm } from "../ui/components/glossary.ts";
import { linkCard } from "../ui/components/kit.ts";
import { esc } from "../ui/html.ts";
import { icon } from "../ui/icons.ts";
import type { SiteData } from "./data.ts";
import { GLOSSARY } from "./labels.ts";
import { transparencyOf } from "./transparency-data.ts";
import { statePath } from "./transparency-parts.ts";
import { EVIDENCE_FIRST, scoreText, subject } from "./transparency-words.ts";

function cityLine(data: SiteData, file: PlaceFile): string {
  const t = transparencyOf(data);
  const state = data.places.find((p) => p.place.id === file.place.stateId);
  if (t === null || state === undefined) return "";
  const audit = latestCityAudit(t.fac, file.place.name, state.place.slug);
  if (audit === undefined) return "";
  const year = audit.fyEnd.slice(0, 4);
  const timing = audit.onTime
    ? "within the nine-month federal deadline"
    : "after the nine-month federal deadline";
  const next = audit.nextAuditOverdueNotFiled
    ? " The next one is past its deadline and not yet filed."
    : "";
  const text = `the fiscal ${year} audit was accepted ${audit.days} days after the year ended, ${timing}.${next}`;
  const single = GLOSSARY["single-audit"];
  const what =
    single === undefined
      ? "Federal single audit"
      : `Federal ${glossaryTerm({ term: single.term, definition: single.definition, href: "/glossary/#single-audit" })}`;
  return `<div class="block"><h3 class="block-title">Transparency</h3><p class="block-note">${icon("info", "icon")}<span>${what}: ${esc(text)} <a href="${esc(audit.url)}">Federal Audit Clearinghouse record</a> · <a href="/transparency/#cities">All cities</a></span></p></div>`;
}

/**
 * The Overview's Transparency link card for a state (redesign §5.5): how many of the 16 criteria
 * we found evidence for, and where the evidence is. No score until the criteria are approved.
 */
export function transparencyLinkCard(data: SiteData, file: PlaceFile, href?: string): string {
  if (file.place.kind !== "state") return "";
  const t = transparencyOf(data);
  const evidence = t?.evidence.get(file.place.id);
  const p = t?.scores.places.find((x) => x.fips === file.place.id);
  if (t === null || evidence === undefined || evidence.length === 0) return "";
  const answered = evidence.filter((e) => e.value !== "unknown").length;
  const who = subject(file.place.name);
  const capital = who.charAt(0).toUpperCase() + who.slice(1);
  // Once the criteria are approved the card leads with the score; until then, with the evidence.
  const scored = t.publishScores && p !== undefined && p.score !== null;
  return linkCard({
    href: href ?? `/${statePath(file)}/`,
    eyebrow: "Transparency",
    big: scored ? `${scoreText(p.score ?? 0)} of 100` : `${answered} of ${evidence.length}`,
    text: esc(
      scored
        ? `${capital} scores ${scoreText(p.score ?? 0)} of 100 for what its government publishes about its money. What ${who} publishes, criterion by criterion.`
        : `What ${who} publishes about its money: evidence for ${answered} of ${evidence.length} criteria. ${EVIDENCE_FIRST}`,
    ),
  });
}

/** A city's single-audit timing in one line, for its Overview (the city has no evidence tab). */
export function citySingleAudit(data: SiteData, file: PlaceFile): string {
  return file.place.kind === "city" ? cityLine(data, file) : "";
}
