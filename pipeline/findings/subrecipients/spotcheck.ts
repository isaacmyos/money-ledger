// Spot check of the subrecipient counts for two states against an independent read of the FAC API:
// every pass-through row whose name *contains* the state's name anywhere (not only at the start),
// or starts with its postal code (alone or after "State of"), for one audit year. Each subrecipient report that read finds is sorted into "counted", or the
// reason it isn't, and the reports counted must be exactly the state's file's subrecipient count.
// FAC's search page (app.fac.gov) is closed to programs by its robots.txt and has no pass-through
// filter, so the check reads the same data through the API. Results go in docs/findings-method.md.
//
//   NODE_USE_ENV_PROXY=1 npx tsx pipeline/findings/subrecipients/spotcheck.ts [--offline]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateSubrecipientsFile } from "../../../schema/subrecipients.ts";
import { API, cachedGet, ROOT } from "../fac-api.ts";
import { placeAudits } from "../places.ts";
import { inForce } from "./aggregate.ts";
import { readManifest } from "../../lib/manifest.ts";
import { fetchYear, passRow, WORKER } from "./fetch.ts";
import { matcher, normalize, readAliases } from "./match.ts";
import { targets } from "./targets.ts";
import { entryOf, must } from "../../../shared/must.ts";
import { isMain } from "../../lib/cli.ts";

export const CHECKS = [
  { fips: "50", year: 2025 },
  { fips: "56", year: 2025 },
] as const;

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  // A manifest of its own: the spot check's reads verify the data and are not inputs to it.
  const spot = `${WORKER}-spotcheck`;
  const manifest = readManifest(join(ROOT, `data/raw-manifests/${spot}.json`), spot);
  const all = targets();
  const m = matcher(all, readAliases());
  const own = new Map(placeAudits().map((p) => [p.placeId, new Set(p.reportIds)]));
  for (const c of CHECKS) {
    const t = must(
      all.find((x) => x.placeId === c.fips),
      `a target for ${c.fips}`,
    );
    const word = t.name.toLowerCase();
    // The state's name anywhere, or its postal code first ("VT Agency of Education", "State of VT").
    const code = t.postal.toLowerCase();
    const or = `or=(passthrough_name.ilike.*${encodeURIComponent(word)}*,passthrough_name.ilike.${code}%20*,passthrough_name.ilike.state%20of%20${code}*)`;
    const url = `${API}/passthrough?audit_year=eq.${c.year}&${or}&select=report_id,award_reference,passthrough_name&order=report_id,award_reference&limit=20000`;
    const rows = await cachedGet(
      manifest,
      url,
      `data/raw/findings-subrecipients/spotcheck-${c.fips}-${c.year}.json`,
      `FAC spot check: pass-through names containing "${t.name}" or starting "${t.postal} " or "State of ${t.postal}", audit year ${c.year}`,
      offline,
      passRow,
    );
    if (rows.length >= 20000) throw new Error("spot check read is longer than one page");
    const general = inForce((await fetchYear(c.year, true)).general);
    const file = validateSubrecipientsFile(
      JSON.parse(readFileSync(join(ROOT, "data/subrecipients", `${c.fips}.json`), "utf8")),
    );
    const year = must(
      file.years.find((y) => y.auditYear === c.year),
      `audit year ${c.year} in ${c.fips}`,
    );
    const why = new Map<string, string>(); // report id -> verdict (counted wins)
    for (const r of rows) {
      const g = general.get(r.report_id);
      const name = r.passthrough_name ?? "";
      let verdict: string;
      if (g === undefined) verdict = "no general record in force";
      else if (m.match(name, g.auditee_state).some((h) => h.target === t))
        verdict =
          own.get(t.placeId)?.has(g.report_id) === true ||
          (g.entity_type === "state" && g.auditee_state === t.postal)
            ? "the state's own agencies' audits, left out"
            : "counted";
      else if (normalize(name).postal !== null)
        verdict = "begins with the postal code, for an auditee in another state";
      else if (!normalize(name).name.startsWith(word))
        verdict =
          "name doesn't begin with the state's name (a university, \"Department of ..., State of ...\")";
      else
        verdict =
          "begins with the state's name but isn't one of its offices (listed in the review report)";
      if (why.get(r.report_id) !== "counted") why.set(r.report_id, verdict);
    }
    const counted = [...why].filter(([id, v]) => v === "counted" && general.has(id));
    const ueis = new Set(counted.map(([id]) => entryOf(general, id).auditee_uei));
    const tally = new Map<string, number>();
    for (const v of why.values()) tally.set(v, (tally.get(v) ?? 0) + 1);
    console.log(`${t.name}, audit year ${c.year}: ${why.size} reports name "${t.name}" anywhere`);
    for (const [v, n] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${v}`);
    console.log(
      `  counted auditees ${ueis.size}; file says ${year.subrecipients} ${ueis.size === year.subrecipients ? "(equal)" : "(DIFFERENT)"}`,
    );
    if (ueis.size !== year.subrecipients) process.exitCode = 1;
  }
}

if (isMain(import.meta)) await main();
