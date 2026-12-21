// Anomaly scan report.
//
//   npx tsx pipeline/census/anomalies-run.ts             rewrite docs/data-anomalies.md (open cases)
//                                                        and docs/archive/data-anomalies-2026.md
//                                                        (explained cases) from the place files and
//                                                        the committed allowlist
//   npx tsx pipeline/census/anomalies-run.ts --classify  also redraft tests/anomalies/allowlist.json
//                                                        from the raw item codes (needs data/raw)
//
// --classify files each scan result under a checked finding (anomaly-findings.ts) or a rule
// (anomaly-causes.ts). Run it after a data refresh only when every new case has been looked at:
// the test exists so that a new jump can't slip onto the site unexplained.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PlaceFile } from "../../schema/types.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import {
  ALLOWLIST_PATH,
  CAUSES,
  THRESHOLDS,
  allowlistIndex,
  anomalyKey,
  fieldValue,
  parseAllowlist,
  readPlaceFiles,
  scanPlaces,
  type Allowlist,
  type AllowlistGroup,
  type Anomaly,
  type Cause,
} from "./anomalies.ts";
import {
  classifyChange,
  classifyRatio,
  deltasFor,
  evidenceOf,
  itemsFor,
  loadItemIndex,
  recordKey,
  type ItemIndex,
  type SeriesContext,
} from "./anomaly-causes.ts";
import { FINDINGS, findingFor } from "./anomaly-findings.ts";
import { must } from "../../shared/must.ts";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DOC_PATH = "docs/data-anomalies.md";
const ARCHIVE_PATH = "docs/archive/data-anomalies-2026.md";
const ARCHIVE_REL = "archive/data-anomalies-2026.md";
const OPEN_ITEMS = "## Open items";
const log = (line: string) => console.log(`[anomalies] ${line}`);

const ABOUT =
  "Every year-over-year swing and revenue/spending ratio that pipeline/census/anomalies.ts flags in data/places, grouped by explanation. Cases are keyed placeId|scope|fiscalYear|field; each value is the evidence (the Census items that moved, in dollars). Groups with checked: true were checked case by case (docs/data-anomalies.md); the others were assigned by a rule over the raw item codes (pipeline/census/anomaly-causes.ts). tests/anomalies/anomalies.test.ts fails on any scan result not listed here.";

/** The case's field in the records after it, its last pre-2020 value, and the later raw items. */
function seriesContext(index: ItemIndex, places: readonly PlaceFile[], a: Anomaly): SeriesContext {
  const records = must(
    places.find((p) => p.place.id === a.placeId),
    `place file ${a.placeId}`,
  )
    .records.filter((r) => r.scope === a.scope)
    .sort((x, y) => x.fiscalYear - y.fiscalYear);
  const later = records.filter((r) => r.fiscalYear > a.fiscalYear);
  const pre = records.filter((r) => r.fiscalYear < 2020).at(-1);
  return {
    later: later.map((r) => fieldValue(r, a.field)),
    preRelief: pre === undefined ? null : fieldValue(pre, a.field),
    laterItems: later
      .map((r) => index.get(recordKey(a.placeId, a.scope, r.fiscalYear)))
      .filter((x) => x !== undefined),
  };
}

function classifyAll(anomalies: readonly Anomaly[]): Allowlist {
  const places = readPlaceFiles(join(REPO, "data/places"));
  const index = loadItemIndex(REPO, places);
  if (!index)
    throw new Error("--classify needs the cached raw files in data/raw/census and data/raw/cities");
  const groups = new Map<string, AllowlistGroup>();
  const add = (
    id: string,
    cause: Cause,
    checked: boolean,
    reason: string,
    key: string,
    ev: string,
  ) => {
    const g = groups.get(id) ?? { id, cause, checked, reason, cases: {} };
    g.cases[key] = ev;
    groups.set(id, g);
  };
  for (const a of anomalies) {
    const key = anomalyKey(a);
    const { before, after } = itemsFor(index, a);
    if (!after) throw new Error(`No raw items for ${key}`);
    // A change is read against the year before it, which a ratio doesn't need.
    const earlier = () => must(before, `the raw items before ${key}`);
    const finding = findingFor(a);
    if (finding) {
      const evidence =
        a.kind === "change"
          ? evidenceOf(deltasFor(a, earlier(), after))
          : classifyRatio(a, after).evidence;
      add(finding.id, finding.cause, true, finding.reason, key, evidence);
      continue;
    }
    const { rule, evidence } =
      a.kind === "change"
        ? classifyChange(a, earlier(), after, seriesContext(index, places, a))
        : classifyRatio(a, after);
    add(rule.id, rule.cause, rule.checked ?? false, rule.reason, key, evidence);
  }
  const unused = FINDINGS.filter((f) => !groups.has(f.id)).map((f) => f.id);
  if (unused.length > 0)
    throw new Error(`Findings that match no scan result: ${unused.join(", ")}`);
  const sorted = [...groups.values()]
    .map((g) => ({
      ...g,
      cases: Object.fromEntries(
        Object.entries(g.cases).sort(([x], [y]) => x.localeCompare(y, "en")),
      ),
    }))
    .sort((x, y) => Number(y.checked) - Number(x.checked) || x.id.localeCompare(y.id, "en"));
  return {
    about: ABOUT,
    thresholds: {
      share: THRESHOLDS.share,
      dollars: { ...THRESHOLDS.dollars },
      ratio: { ...THRESHOLDS.ratio },
    },
    groups: sorted,
  };
}

const usd = (dollars: number): string => {
  const abs = Math.abs(dollars);
  const s =
    abs >= 1e9
      ? `$${(abs / 1e9).toFixed(2)}B`
      : abs >= 1e6
        ? `$${(abs / 1e6).toFixed(1)}M`
        : `$${Math.round(abs / 1e3)}K`;
  return dollars < 0 ? `-${s}` : s;
};

const SCOPE_LABEL = {
  state_government: "state",
  state_and_local: "state+local",
  city_government: "city",
  federal: "federal",
} as const;

const fieldLabel = (f: string) =>
  f
    .replace("revenue.bySource.", "rev: ")
    .replace("spending.byFunction.", "spend: ")
    .replace("revenue.total", "REVENUE TOTAL")
    .replace("spending.total", "SPENDING TOTAL")
    .replace("debtOutstanding", "DEBT")
    .replace("revenue/spending", "RATIO revenue/spending");

const placeLabel = (a: Anomaly) =>
  a.placeKind === "city" ? `${a.placeName}, ${a.state}` : a.placeName;

/** A case is open while its group's cause is "unexplained", or while it is in no group at all. */
function isOpen(index: ReturnType<typeof allowlistIndex>, a: Anomaly): boolean {
  const g = index.get(anomalyKey(a));
  return g === undefined || g.cause === "unexplained";
}

/** The case tables, with each case's rank among all cases of its kind. */
function caseTables(
  lines: string[],
  anomalies: readonly Anomaly[],
  list: Allowlist,
  keep: (a: Anomaly) => boolean,
  titles: { swings: string; ratios: string },
): void {
  const index = allowlistIndex(list);
  const swings = anomalies.filter((a) => a.kind === "change");
  const ratios = anomalies.filter((a) => a.kind === "ratio");
  const table = (rows: readonly Anomaly[], title: string) => {
    const kept = rows.filter(keep);
    lines.push("", `## ${title} (${kept.length})`, "");
    lines.push(
      "| # | Place | Scope | FY | Field | Before | After | Change | Group | Items that moved |",
      "| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |",
    );
    rows.forEach((a, i) => {
      if (!keep(a)) return;
      const g = index.get(anomalyKey(a));
      const ev = g?.cases[anomalyKey(a)] ?? "";
      if (a.kind === "change") {
        const pct =
          a.before === 0
            ? "new"
            : `${a.change > 0 ? "+" : ""}${Math.round((a.change / Math.abs(a.before)) * 100)}%`;
        lines.push(
          `| ${i + 1} | ${cell(placeLabel(a))} | ${SCOPE_LABEL[a.scope]} | ${a.previousYear}→${a.fiscalYear} | ${fieldLabel(a.field)} | ${usd(a.before)} | ${usd(a.after)} | ${usd(a.change)} (${pct}) | ${g ? `\`${g.id}\`` : "**NOT IN ALLOWLIST**"} | ${cell(ev)} |`,
        );
      } else {
        lines.push(
          `| ${i + 1} | ${cell(placeLabel(a))} | ${SCOPE_LABEL[a.scope]} | ${a.fiscalYear} | ratio ${a.ratio.toFixed(2)} | rev ${usd(a.revenue)} | spend ${usd(a.spending)} | ${usd(a.revenue - a.spending)} | ${g ? `\`${g.id}\`` : "**NOT IN ALLOWLIST**"} | ${cell(ev)} |`,
        );
      }
    });
  };
  table(swings, titles.swings);
  table(ratios, titles.ratios);
}

const cell = (s: string) => s.replace(/\|/g, "\\|");
const ratioRange = `${THRESHOLDS.ratio.low}-${THRESHOLDS.ratio.high}`;

/** The generated index at the top of the doc: the groups whose cases are still open. */
function openItems(anomalies: readonly Anomaly[], list: Allowlist): string[] {
  const index = allowlistIndex(list);
  const open = anomalies.filter((a) => isOpen(index, a));
  const byGroup = new Map<string, number>();
  for (const a of open) {
    const id = index.get(anomalyKey(a))?.id ?? "NOT IN ALLOWLIST";
    byGroup.set(id, (byGroup.get(id) ?? 0) + 1);
  }
  const lines = [
    OPEN_ITEMS,
    "",
    `Generated. ${open.length} of the ${anomalies.length} cases are open: their cause is \`unexplained\` (the items that moved are listed, but no audited report or Census note has been checked), or they are in no group. They are in the tables at the end of this file, by group:`,
    "",
    "| Group | Checked | Open cases |",
    "| --- | --- | ---: |",
  ];
  for (const [id, n] of [...byGroup].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))) {
    const g = list.groups.find((x) => x.id === id);
    lines.push(`| ${g ? `\`${id}\`` : `**${id}**`} | ${g?.checked ? "yes" : "rule"} | ${n} |`);
  }
  lines.push(
    "",
    `The ${anomalies.length - open.length} explained cases, checked case by case or given a likely cause by rule, are listed in [${ARCHIVE_REL}](${ARCHIVE_REL}).`,
    "",
  );
  return lines;
}

function renderDoc(anomalies: readonly Anomaly[], list: Allowlist, intro: string): string {
  const index = allowlistIndex(list);
  const swings = anomalies.filter((a) => a.kind === "change");
  const ratios = anomalies.filter((a) => a.kind === "ratio");
  const causeCount = new Map<string, number>();
  for (const a of anomalies) {
    const g = index.get(anomalyKey(a));
    // Rule-assigned causes are likely, not confirmed; the table says so (review round 2, R2-M4).
    const how = g?.checked
      ? " (checked)"
      : g?.cause === "unexplained"
        ? " (flagged; not checked)"
        : " (likely; assigned by rule, not checked)";
    const k = g ? `${g.cause}${how}` : "NOT IN ALLOWLIST";
    causeCount.set(k, (causeCount.get(k) ?? 0) + 1);
  }
  // The open items go after the title and the first paragraph, above the first hand-written section.
  const firstSection = intro.indexOf("\n## ");
  const head = firstSection === -1 ? intro.trimEnd() : intro.slice(0, firstSection).trimEnd();
  const rest = firstSection === -1 ? "" : intro.slice(firstSection + 1).trimEnd();
  const lines: string[] = [head, "", ...openItems(anomalies, list), rest, ""];
  lines.push("## Counts", "");
  lines.push(
    `${anomalies.length} cases: ${swings.length} year-over-year swings and ${ratios.length} revenue/spending ratios outside ${ratioRange}.`,
    "",
    "| Cause | Cases |",
    "| --- | ---: |",
  );
  for (const [k, n] of [...causeCount].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])))
    lines.push(`| ${k} | ${n} |`);
  lines.push("", "Causes:", "");
  for (const [k, v] of Object.entries(CAUSES)) lines.push(`- \`${k}\`: ${v}`);
  lines.push("", "## Groups", "");
  lines.push("| Group | Cause | Checked | Cases | Reason |", "| --- | --- | --- | ---: | --- |");
  for (const g of list.groups)
    lines.push(
      `| \`${g.id}\` | ${g.cause} | ${g.checked ? "yes" : "rule"} | ${Object.keys(g.cases).length} | ${cell(g.reason)} |`,
    );
  caseTables(lines, anomalies, list, (a) => isOpen(index, a), {
    swings: "Open year-over-year swings, largest first",
    ratios: `Open revenue/spending ratios outside ${ratioRange}, largest gap first`,
  });
  return `${lines.join("\n")}\n`;
}

/** The explained cases, kept out of the main doc so it stays readable (code review, "Docs"). */
function renderArchive(anomalies: readonly Anomaly[], list: Allowlist): string {
  const index = allowlistIndex(list);
  const lines = [
    "# Data anomalies: explained cases (2026)",
    "",
    `Generated by \`pipeline/census/anomalies-run.ts\` with [../data-anomalies.md](../data-anomalies.md), which explains the scan, the causes and the groups, and lists the open cases. These are the cases with a cause: checked case by case (group marked "yes") or given a likely cause by a rule over Census's item codes. Each row keeps its rank among all cases of its kind, largest first.`,
  ];
  caseTables(lines, anomalies, list, (a) => !isOpen(index, a), {
    swings: "Explained year-over-year swings, largest first",
    ratios: `Explained revenue/spending ratios outside ${ratioRange}, largest gap first`,
  });
  return `${lines.join("\n")}\n`;
}

/** The hand-written part of the doc: everything above "## Counts", less the generated open items. */
function docIntro(): string {
  const path = join(REPO, DOC_PATH);
  if (!existsSync(path)) return "# Data anomalies\n";
  let text = readFileSync(path, "utf8");
  const at = text.indexOf("\n## Counts\n");
  if (at !== -1) text = text.slice(0, at + 1);
  const open = text.indexOf(`\n${OPEN_ITEMS}\n`);
  if (open === -1) return text;
  const next = text.indexOf("\n## ", open + 1);
  return text.slice(0, open + 1) + (next === -1 ? "" : text.slice(next + 1));
}

function writeIfChanged(rel: string, text: string): void {
  const path = join(REPO, rel);
  if (existsSync(path) && readFileSync(path, "utf8") === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  log(`wrote ${rel}`);
}

async function main() {
  const places = readPlaceFiles(join(REPO, "data/places"));
  const anomalies = scanPlaces(places);
  log(`${anomalies.length} cases in ${places.length} place files`);
  let list: Allowlist;
  if (process.argv.includes("--classify")) {
    list = classifyAll(anomalies);
    if (await writeJsonIfChanged(join(REPO, ALLOWLIST_PATH), list)) log(`wrote ${ALLOWLIST_PATH}`);
  } else {
    list = parseAllowlist(JSON.parse(readFileSync(join(REPO, ALLOWLIST_PATH), "utf8")));
  }
  writeIfChanged(DOC_PATH, renderDoc(anomalies, list, docIntro()));
  writeIfChanged(ARCHIVE_PATH, renderArchive(anomalies, list));
  const index = allowlistIndex(list);
  const missing = anomalies.filter((a) => !index.has(anomalyKey(a)));
  if (missing.length > 0) log(`${missing.length} cases are not in the allowlist`);
}

await main();
