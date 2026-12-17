// The normalizer's change log as Markdown (docs/transparency-normalization.md): the rule for each
// criterion, then every changed value with its reason, grouped by criterion.
import type { Value } from "../../schema/transparency-evidence.ts";
import type { Change } from "./normalize.ts";
import type { RuleId } from "./rulings.ts";

const show = (v: Value): string => (typeof v === "number" ? String(v) : v);

const cell = (text: string): string => text.replace(/\|/g, "\\|");

function what(c: Change): string {
  const parts: string[] = [];
  if (c.from !== c.to) parts.push(`${show(c.from)} → ${show(c.to)}`);
  else parts.push(`${show(c.to)} (unchanged)`);
  if (c.flagsAdded.length > 0) parts.push(`flagged ${c.flagsAdded.join(", ")}`);
  if (c.noteChanged) parts.push("note rewritten");
  return parts.join("; ");
}

const RULE_ORDER: readonly RuleId[] = ["c2", "c3", "c4", "c6", "c10", "c11", "c12", "volcker"];

const TITLES: Readonly<Record<RuleId, string>> = {
  c2: "Criterion 2: bulk download",
  c3: "Criterion 3: how current the payment data is",
  c4: "Criterion 4: years of payment history",
  c6: "Criterion 6: enacted budget in a searchable form",
  c10: "Criterion 10: employee pay by job title",
  c11: "Criterion 11: federal single audit on time",
  c12: "Criterion 12: open data portal or law",
  volcker: "Criteria 13 to 16: Volcker Alliance values merged for states 45 to 56",
};

export function changeLog(
  changes: readonly Change[],
  names: ReadonlyMap<string, string>,
  rules: Readonly<Record<RuleId, string>>,
): string {
  const valueChanges = changes.filter((c) => c.from !== c.to).length;
  const sections = RULE_ORDER.flatMap((rule) => {
    const list = changes
      .filter((c) => c.rule === rule)
      .sort((a, b) => a.fips.localeCompare(b.fips) || a.criterion - b.criterion);
    if (list.length === 0) return [];
    const rows = list
      .map(
        (c) =>
          `| ${cell(names.get(c.fips) ?? c.fips)} (${c.fips}) | ${c.criterion} | ${cell(what(c))} | ${cell(c.reason)} |`,
      )
      .join("\n");
    return [
      `## ${TITLES[rule]}

**Rule.** ${rules[rule]}

${list.length} ${list.length === 1 ? "entry" : "entries"} changed.

| Place | Criterion | Change | Reason |
| --- | --- | --- | --- |
${rows}
`,
    ];
  });
  const counts = RULE_ORDER.map((rule) => {
    const n = changes.filter((c) => c.rule === rule).length;
    return n === 0 ? "" : `| ${TITLES[rule]} | ${n} |`;
  })
    .filter((line) => line !== "")
    .join("\n");
  return `# Transparency evidence: normalization log

Written by \`pipeline/transparency/normalize.ts --write\`. Many people checked states in parallel and read some criteria differently; the normalizer applies one rule per criterion to all 51 places. It changes a value only where the evidence the ruling was made on is still the recorded evidence, so a later re-check is never overwritten.

${changes.length} entries changed, ${valueChanges} of them in value; the others gained a flag or a clearer note.

| Rule | Entries |
| --- | --- |
${counts}

${sections.join("\n")}`;
}
