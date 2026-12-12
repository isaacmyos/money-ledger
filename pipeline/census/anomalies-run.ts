// Anomaly scan report.
//
//   npx tsx pipeline/census/anomalies-run.ts             rewrite docs/data-anomalies.md from the
//                                                        place files and the committed allowlist
//   npx tsx pipeline/census/anomalies-run.ts --classify  also redraft tests/anomalies/allowlist.json
//                                                        from the raw item codes (needs data/raw)
//
// --classify files each scan result under a checked finding (anomaly-findings.ts) or a rule
// (anomaly-causes.ts). Run it after a data refresh only when every new case has been looked at:
// the test exists so that a new jump can't slip onto the site unexplained.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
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

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const DOC_PATH = "docs/data-anomalies.md";
const log = (line: string) => console.log(`[anomalies] ${line}`);

const ABOUT =
  "Every year-over-year swing and revenue/spending ratio that pipeline/census/anomalies.ts flags in data/places, grouped by explanation. Cases are keyed placeId|scope|fiscalYear|field; each value is the evidence (the Census items that moved, in dollars). Groups with checked: true were checked case by case (docs/data-anomalies.md); the others were assigned by a rule over the raw item codes (pipeline/census/anomaly-causes.ts). tests/anomalies/anomalies.test.ts fails on any scan result not listed here.";

/** The case's field in the records after it, its last pre-2020 value, and the later raw items. */
function seriesContext(index: ItemIndex, places: readonly PlaceFile[], a: Anomaly): SeriesContext {
  const records = places
    .find((p) => p.place.id === a.placeId)!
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
    if (!after || (a.kind === "change" && !before)) throw new Error(`No raw items for ${key}`);
    const finding = findingFor(a);
    if (finding) {
      const evidence =
        a.kind === "change"
          ? evidenceOf(deltasFor(a, before!, after))
          : classifyRatio(a, after).evidence;
      add(finding.id, finding.cause, true, finding.reason, key, evidence);
      continue;
    }
    const { rule, evidence } =
      a.kind === "change"
        ? classifyChange(a, before!, after, seriesContext(index, places, a))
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

function renderDoc(anomalies: readonly Anomaly[], list: Allowlist, intro: string): string {
  const index = allowlistIndex(list);
  const cell = (s: string) => s.replace(/\|/g, "\\|");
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
  const lines: string[] = [intro.trimEnd(), ""];
  lines.push("## Counts", "");
  lines.push(
    `${anomalies.length} cases: ${swings.length} year-over-year swings and ${ratios.length} revenue/spending ratios outside ${THRESHOLDS.ratio.low}-${THRESHOLDS.ratio.high}.`,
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
  const table = (rows: readonly Anomaly[], title: string) => {
    lines.push("", `## ${title}`, "");
    lines.push(
      "| # | Place | Scope | FY | Field | Before | After | Change | Group | Items that moved |",
      "| ---: | --- | --- | ---: | --- | ---: | ---: | ---: | --- | --- |",
    );
    rows.forEach((a, i) => {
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
  table(swings, `All year-over-year swings, largest first (${swings.length})`);
  table(
    ratios,
    `All revenue/spending ratios outside ${THRESHOLDS.ratio.low}-${THRESHOLDS.ratio.high}, largest gap first (${ratios.length})`,
  );
  return `${lines.join("\n")}\n`;
}

/** The hand-written part of the doc: everything above the generated "## Counts". */
function docIntro(): string {
  const path = join(REPO, DOC_PATH);
  if (!existsSync(path)) return "# Data anomalies\n";
  const text = readFileSync(path, "utf8");
  const at = text.indexOf("\n## Counts\n");
  return at === -1 ? text : text.slice(0, at + 1);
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
  const doc = renderDoc(anomalies, list, docIntro());
  const path = join(REPO, DOC_PATH);
  if (!existsSync(path) || readFileSync(path, "utf8") !== doc) {
    writeFileSync(path, doc);
    log(`wrote ${DOC_PATH}`);
  }
  const index = allowlistIndex(list);
  const missing = anomalies.filter((a) => !index.has(anomalyKey(a)));
  if (missing.length > 0) log(`${missing.length} cases are not in the allowlist`);
}

await main();
