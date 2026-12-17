// Makes the transparency evidence follow one rule per criterion across all 51 places, and reports
// every value it changes with the reason. It never changes anything silently: without --write it
// only prints what it would change.
// Usage: npx tsx pipeline/transparency/normalize.ts [--write | --check]
// With --check it fails when anything would change, or when two rules conflict.
// With --write it rewrites data/transparency/<fips>.json and writes the change log to
// docs/transparency-normalization.md. A second run finds nothing to change.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { writeJsonIfChanged } from "../lib/json.ts";
import {
  auditOnTime,
  latestStateAudit,
  validateFacFile,
  type FacFile,
} from "../../schema/transparency-fac.ts";
import {
  daysBetween,
  evidenceSchema,
  validateEvidenceFile,
  type Evidence,
  type Flag,
  type Value,
} from "../../schema/transparency-evidence.ts";
import { readEvidenceDir } from "../../shared/transparency.ts";
import {
  CURRENCY,
  CURRENCY_FIXES,
  NOTE_UPDATES,
  RULED_CHECK_DATE,
  RULES,
  RULINGS,
  type RuleId,
  type Ruling,
} from "./rulings.ts";
import { changeLog } from "./changelog.ts";
import { geoFileSchema } from "../../schema/geo.ts";
import { readJson } from "../../shared/read-json.ts";

export interface Change {
  fips: string;
  criterion: number;
  rule: RuleId;
  reason: string;
  from: Value;
  to: Value;
  /** True when the note or URL changed too. */
  noteChanged: boolean;
  flagsAdded: Flag[];
}

export interface NormalizeResult {
  evidence: Map<string, Evidence[]>;
  changes: Change[];
  /** Rulings that no longer match the evidence (it was re-checked since); left untouched. */
  conflicts: string[];
}

export type PendingFile = Record<string, Evidence[]>;

const pendingSchema = z.record(z.string().regex(/^\d{2}$/), z.array(evidenceSchema));

const sameFlags = (a: readonly Flag[] | undefined, b: readonly Flag[] | undefined): boolean =>
  (a ?? []).join() === (b ?? []).join();

class Book {
  readonly changes: Change[] = [];
  readonly conflicts: string[] = [];

  constructor(readonly evidence: Map<string, Evidence[]>) {}

  entry(fips: string, criterion: number): Evidence | undefined {
    return this.evidence.get(fips)?.[criterion - 1];
  }

  /** Replaces one entry and records the change, if anything differs. */
  set(fips: string, next: Evidence, rule: RuleId, reason: string): void {
    const list = this.evidence.get(fips);
    const prev = list?.[next.criterion - 1];
    if (list === undefined || prev === undefined) return;
    const noteChanged = prev.note !== next.note || prev.url !== next.url;
    const flagsAdded = (next.flags ?? []).filter((f) => !(prev.flags ?? []).includes(f));
    if (
      prev.value === next.value &&
      !noteChanged &&
      prev.checked === next.checked &&
      sameFlags(prev.flags, next.flags)
    )
      return;
    list[next.criterion - 1] = next;
    this.changes.push({
      fips,
      criterion: next.criterion,
      rule,
      reason,
      from: prev.value,
      to: next.value,
      noteChanged,
      flagsAdded,
    });
  }
}

function applyRuling(book: Book, ruling: Ruling): void {
  const e = book.entry(ruling.fips, ruling.criterion);
  if (e === undefined) {
    book.conflicts.push(`${ruling.fips} criterion ${ruling.criterion}: no evidence file`);
    return;
  }
  const done =
    e.value === ruling.to &&
    (ruling.note === undefined || e.note === ruling.note) &&
    (ruling.url === undefined || e.url === ruling.url);
  if (done) return;
  if (e.checked > ruling.checked || e.value !== ruling.from) {
    book.conflicts.push(
      `${ruling.fips} criterion ${ruling.criterion}: ruling expects "${ruling.from}" checked by ${ruling.checked}, found "${e.value}" checked ${e.checked}; left as is`,
    );
    return;
  }
  book.set(
    ruling.fips,
    { ...e, value: ruling.to, note: ruling.note ?? e.note, url: ruling.url ?? e.url },
    ruling.rule,
    ruling.reason,
  );
}

/** Criterion 3: recount days from the data's own date; flag dates that came from a stamp. */
function applyCurrency(book: Book): void {
  for (const [fips, { asOf, basis }] of Object.entries(CURRENCY)) {
    const e = book.entry(fips, 3);
    if (e === undefined || e.checked > RULED_CHECK_DATE) {
      book.conflicts.push(`${fips} criterion 3: evidence re-checked since the ruling; left as is`);
      continue;
    }
    const days = daysBetween(asOf, e.checked);
    const fix = CURRENCY_FIXES[fips];
    const next: Evidence = { ...e, value: days, note: fix?.note ?? e.note };
    if (basis === "stamp") next.flags = ["updated-stamp"];
    else delete next.flags;
    const reason =
      fix !== undefined
        ? fix.reason
        : typeof e.value === "number" && e.value !== days
          ? `${asOf} to ${e.checked} is ${days} days, not ${e.value}.`
          : basis === "stamp"
            ? `The date is a "last updated" stamp or stated schedule, not the end of the data's period.`
            : "Counted from the data's own latest date.";
    book.set(fips, next, "c3", reason);
  }
}

/** Criterion 11 follows the Federal Audit Clearinghouse, including audits now overdue. */
function applyAudits(book: Book, fac: FacFile): void {
  for (const fips of book.evidence.keys()) {
    const e = book.entry(fips, 11);
    const audit = latestStateAudit(fac, fips);
    if (e === undefined || audit === undefined || e.value === "unknown") continue;
    const value = auditOnTime(audit) ? "yes" : "no";
    const reason = audit.nextAuditOverdueNotFiled
      ? `The fiscal ${audit.auditYear} audit was on time, but the next one is past its deadline and not filed.`
      : `The Federal Audit Clearinghouse shows the fiscal ${audit.auditYear} audit ${audit.onTime ? "on time" : "late"}.`;
    book.set(fips, { ...e, value }, "c11", reason);
  }
}

/** A note that records no check of the state's own pages. */
const UNCHECKED = /^(?:We haven't checked|The Volcker Alliance's study covered)/;

/** Criteria 13-16: Volcker's FY2019 indicators fill what a direct check left unknown. */
function applyPending(book: Book, pending: PendingFile): void {
  for (const [fips, entries] of Object.entries(pending)) {
    for (const p of entries) {
      const e = book.entry(fips, p.criterion);
      if (e === undefined || e.value !== "unknown") continue;
      // What our own look found stays beside the Volcker value, not inside its sentence, so the
      // page can say whose answer it is (QA states-c 4).
      const own = UNCHECKED.test(e.note) ? {} : { ownCheck: e.note };
      book.set(
        fips,
        { ...p, ...own },
        "volcker",
        `Unknown after a direct check; the FY2019 indicator was "${p.value}".`,
      );
    }
  }
}

/** Applies every rule to a copy of the evidence. Pure: the inputs are not modified. */
export function normalize(
  evidence: ReadonlyMap<string, readonly Evidence[]>,
  pending: PendingFile,
  fac: FacFile,
): NormalizeResult {
  const copy = new Map([...evidence].map(([k, v]) => [k, v.map((e) => ({ ...e }))]));
  const book = new Book(copy);
  for (const ruling of RULINGS) applyRuling(book, ruling);
  for (const ruling of NOTE_UPDATES) applyRuling(book, ruling);
  applyCurrency(book);
  applyAudits(book, fac);
  applyPending(book, pending);
  for (const [fips, list] of copy) validateEvidenceFile(list, `normalized ${fips}`);
  return { evidence: copy, changes: book.changes, conflicts: book.conflicts };
}

export function readPending(path: string): PendingFile {
  const parsed = pendingSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!parsed.success) throw new Error(`${path}: ${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export const show = (v: Value): string => (typeof v === "number" ? String(v) : v);

async function main(): Promise<void> {
  const root = join(import.meta.dirname, "..", "..");
  const dir = join(root, "data", "transparency");
  const write = process.argv.includes("--write");
  const fac = validateFacFile(
    JSON.parse(readFileSync(join(dir, "fac-single-audit.json"), "utf8")),
    "data/transparency/fac-single-audit.json",
  );
  const result = normalize(
    readEvidenceDir(dir),
    readPending(join(dir, "volcker-and-acfr-pending.json")),
    fac,
  );
  for (const c of result.changes)
    console.log(
      `${c.fips} #${c.criterion} [${c.rule}] ${show(c.from)} -> ${show(c.to)}${c.flagsAdded.length > 0 ? ` +${c.flagsAdded.join(",")}` : ""}${c.noteChanged ? " (note)" : ""}: ${c.reason}`,
    );
  for (const c of result.conflicts) console.warn(`Conflict: ${c}`);
  console.log(`${result.changes.length} changes, ${result.conflicts.length} conflicts`);
  if (process.argv.includes("--check")) {
    // In step: every rule already holds, so the evidence follows the rules as written.
    if (result.changes.length > 0 || result.conflicts.length > 0) process.exitCode = 1;
    return;
  }
  if (!write) {
    if (result.changes.length > 0) console.log("Dry run: rerun with --write to apply.");
    return;
  }
  if (result.changes.length === 0) {
    console.log("Nothing to change; the change log is left as it is.");
    return;
  }
  for (const [fips, list] of result.evidence)
    await writeJsonIfChanged(join(dir, `${fips}.json`), list);
  const names = new Map(
    readJson(join(root, "data", "geo", "states.json"), geoFileSchema).states.map((s) => [
      s.fips,
      s.name,
    ]),
  );
  writeFileSync(
    join(root, "docs", "transparency-normalization.md"),
    changeLog(result.changes, names, RULES),
  );
  console.log("Wrote the evidence files and docs/transparency-normalization.md");
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  await main();
