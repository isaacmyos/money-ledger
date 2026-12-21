// The stricter summary method (docs/findings-method.md, "How summaries are made and checked"): each summary is built only from
// the auditor's own condition statement, the part of a finding that says what the auditor found.
// No model writes these words. The script finds the condition, picks the sentence(s) that state
// what happened, rewrites the auditor's "we"/"our" as "auditors"/"the", spells out the agency the
// auditor abbreviated, names the program when the sentence does not, and keeps the result to 35
// words. Criteria, causes, effects and recommendations are never used.
import type { Program } from "./join.ts";
import { readableName, requirementNames } from "./labels.ts";
import { capture, firstOf, itemAt, lastOf } from "../../shared/must.ts";

export const MAX_WORDS = 35;

/** The two notices that say a condition could not be summarized (85 + 8 findings). */
export const isUnsummarized = (summary: string): boolean =>
  summary.endsWith("its condition could not be summarized reliably, so see the official report.") ||
  summary.endsWith(
    "is in a table or format that could not be summarized; the official report gives the details.",
  );

const squash = (s: string): string =>
  s
    // No-break and thin spaces (U+00A0, U+2002 to U+200B) are written literally below.
    // eslint-disable-next-line no-irregular-whitespace
    .replace(/[  -​]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
export const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------------------------------------
// 1. Find the condition statement.

/** A heading that opens the condition section. Case-sensitive: "Condition", "CONDITION". */
const CONDITION_HEAD =
  /(?<![Oo]f |[Aa]nd |[Tt]he |[Oo]f\s|[Aa]s a |[Ss]imilar |SIMILAR )(?:Description of |Statement of |DESCRIPTION OF )?(?:Condition|CONDITION|Conition)s?(?:\s*(?:and|&|\/|AND)\s*(?:[Cc]ontext|[Cc]ause|CONTEXT|CAUSE)| Found| FOUND| Observed)?(?:\s*[:.–—-]\s*|\s+)(?=[A-Z(•"“‘’\d])/;
/** Colorado's question-style headings. */
const COLORADO_HEAD =
  /What problems? did the audit work identify(?: and how were the results measured)?\?\s*/;
/** Virginia states the condition right after the questioned-costs header field. */
const VIRGINIA_HEAD = /Known Questioned Costs?:\s*\$?[\d,]+(?:\.\d+)?\s+(?=[A-Z])/;
/** Tennessee and others: a heading line "FINDING" before the statement. */
const FINDING_LINE = /(?:^|\n)\s*FINDING\s*\n/;

/** Headings that end the condition section. */
const SECTION_END =
  /\s(?:Cause(?:s| and Effect| and View[^:\n]*|\/Effect)?|CAUSE(?: AND EFFECT)?|Effect(?:s| of Condition| or Potential Effect)?|EFFECT|Possible Asserted Effect|Criteria(?: or Specific Requirement| or Requirement)?|CRITERIA|Context(?:\/Sampling)?|CONTEXT|Questioned [Cc]osts?|QUESTIONED COSTS?|Known Questioned Costs?|Recommendations?|RECOMMENDATIONS?|Auditor'?s? Recommendation|Repeat Finding(?: from Prior Years?)?|Identification as a Repeat Finding|Prior Year (?:Single Audit )?Finding|Views? of (?:the )?Responsible Officials?|Management'?s? Response|Perspective|Statistically Valid(?: Sample)?|Whether Sampling|Cause of Condition|Effect of Condition|Why did this problem occur\?|Why does this problem matter\?|BACKGROUND(?: AND COMPLIANCE CRITERIA)?|Background|Auditee'?s? Response|Corrective Action)(?:\s*[:.–—-]\s*|\s+)(?=[A-Z(•"“\d$])/;

export type ConditionSource =
  | "condition heading"
  | "Colorado heading"
  | "Virginia header"
  | "FINDING heading"
  | "first statement"
  | "confidential"
  | "cross-reference";

export interface Condition {
  source: ConditionSource;
  body: string; // the condition section; spaces collapsed, line breaks kept
}

const CONFIDENTIAL =
  /(confidential under the provisions|sensitive in nature and not appropriate for public disclosure|Confidential finding)/i;
const CROSS_REF = /\bSee [^.]{0,220}Finding \d{4}-\d+\.?\s*$/;

const lines = (s: string): string =>
  s
    .replace(/\r/g, "")
    // eslint-disable-next-line no-irregular-whitespace
    .replace(/[ \t  -​]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();

function sectionFrom(text: string, start: number): string {
  const rest = text.slice(start);
  const end = SECTION_END.exec(rest);
  return lines(end && end.index > 15 ? rest.slice(0, end.index) : rest.slice(0, 2500));
}

/** Header lines such as "Federal Agency: U.S. Department of Labor" that precede the statement. */
const HEADER_LINE =
  /^(?:\(|[^.]{0,45}:|[A-Z][\w\s/()&,.'’#-]{0,70}:|Finding\s*(?:No\.|Number|Reference)?\s*[\w-]*|\(?\d{4}\s*[-–]\s*\d+\)?|AL\s|ALN\s|Assistance Listing|Federal |Program|Award|Grant|Pass[- ]?through|Compliance|Type of|Repeat|Prior|Questioned|Statistic|State Agency|Agency)/i;

/** For texts with no condition heading: the text after the header lines. */
function afterHeaders(text: string): string {
  const ls = text.split("\n");
  let i = 0;
  while (
    i < ls.length &&
    (ls[i] === "" || HEADER_LINE.test(itemAt(ls, i)) || itemAt(ls, i).length < 60)
  )
    i++;
  return ls.slice(i).join("\n");
}

/** Where the condition section's heading starts in whitespace-collapsed text, or -1. */
export function conditionHeadingAt(collapsed: string): number {
  const m = CONDITION_HEAD.exec(collapsed) ?? COLORADO_HEAD.exec(collapsed);
  if (m) return m.index;
  const v = VIRGINIA_HEAD.exec(collapsed);
  return v ? v.index + v[0].length : -1;
}

export function findCondition(raw: string): Condition {
  const text = lines(raw);
  if (CONFIDENTIAL.test(text) && text.length < 2500) return { source: "confidential", body: text };
  if (CROSS_REF.test(text) && text.length < 450) return { source: "cross-reference", body: text };
  const heads: [RegExp, ConditionSource][] = [
    [CONDITION_HEAD, "condition heading"],
    [COLORADO_HEAD, "Colorado heading"],
    [VIRGINIA_HEAD, "Virginia header"],
    [FINDING_LINE, "FINDING heading"],
  ];
  for (const [re, source] of heads) {
    const m = re.exec(text);
    if (!m) continue;
    const body = sectionFrom(text, m.index + m[0].length);
    if (body.length >= 20) return { source, body };
  }
  return { source: "first statement", body: afterHeaders(text) };
}

// ---------------------------------------------------------------------------------------------
// 2. Split into sentences and pick the one(s) that say what happened.

const ABBREV =
  /\b(U\.S|U\.S\.C|Inc|No|Nos|Co|Corp|Dept|e\.g|i\.e|etc|vs|St|Jr|Sr|Mr|Mrs|Ms|Dr|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|Sec|para|C\.F\.R|Ph\.D|Pub|L|est|approx|ca)\./g;
const DOT = "․"; // stands in for an abbreviation's period while splitting
const HEAD_MARK = "\u0001";

/** A title-case line without end punctuation, such as "Inaccurate Quarterly Reporting". */
function isHeadingLine(l: string): boolean {
  if (l.trim() === "") return false;
  if (/[.!?:;,]$/.test(l) || l.length > 110) return false;
  // A line that opens a parenthesis it doesn't close, or ends on a dash or a joining word, runs on
  // into the next line ("Charges to Federal awards (Title IA, ... ESF –"); it is not a heading.
  if ((l.match(/\(/g) ?? []).length > (l.match(/\)/g) ?? []).length) return false;
  if (/(?:[–—-]|\b(?:and|or|of|the|to|for|with))$/i.test(l.trim())) return false;
  const words = l.split(" ").filter((w) => w.length > 3);
  if (words.length === 0) return true;
  return words.filter((w) => /^[A-Z(“"]/.test(w)).length / words.length >= 0.6;
}

export function sentences(body: string): string[] {
  const ls = body.split("\n");
  // A title-case line is a heading only when the next line starts a new sentence; a line that
  // runs on in lower case is a wrapped sentence.
  const joined = ls
    .map((l, k) => (isHeadingLine(l) && !/^[a-z(]/.test(ls[k + 1] ?? "") ? `${HEAD_MARK}${l}.` : l))
    .join(" ");
  const guarded = joined
    .replace(ABBREV, (m) => m.replace(/\./g, DOT))
    .replace(/\b([A-Z])\.(?=[A-Z]\.)/g, `$1${DOT}`)
    .replace(/(\d)\.(\d)/g, `$1${DOT}$2`);
  return guarded
    .split(new RegExp(`(?<=[.!?:;])\\s+(?=[A-Z•"“(\\d${HEAD_MARK}])|\\s+(?=•)`))
    .map((s) => squash(s.replace(new RegExp(DOT, "g"), ".")))
    .filter((s) => s.length > 0);
}

/** Signs that something was not done or not right: the core of an observation. */
const NEG =
  /\b(did not|does not|do not|was not|were not|is not|are not|had not|has not|have not|could not|cannot|can not|unable|lack(?:ed|s|ing)?|had no|has no|have no|no (?:\w+ )?(?:documentation|evidence|support|process|policy|policies|procedures?|controls?|review|record)|not (?:been )?(?!related\b|limited\b|intended\b|considered\b|designed to\b)\w+ed|not (?:timely|accurate|adequate|sufficient|effective|properly|in compliance|consistently|always|fully)|unallowable|unsupported|improper(?:ly)?|incorrect(?:ly)?|inaccura\w+|untimely|(?:were|was|is|are|been|being|submitted|filed|reported|paid|received|made|issued|completed|performed|recorded|approved|reviewed|returned|sent) late\b|late (?:submissions?|filings?|payments?|reports?)|overstated|understated|over-?reported|under-?reported|omitted|insufficient(?:ly)?|inadequate(?:ly)?|ineffective(?:ly)?|noncomplian\w*|non-complian\w*|failed|fail(?:s|ure)? to|missing|ineligible|remains? un\w+|erroneous(?:ly)?|inappropriate(?:ly)?|contrary to|deficient|wrongly|without (?:evidence|documentation|approval|support|review)|after the (?:required|due|deadline)|past (?:the )?due|(?:days|months) late|(?<!met or )exceed(?:ed|s)? (?:the|its|allowable)(?! \$?[\d,]+ (?:threshold|limit))|duplicate|unaware|(?:before|prior to) the (?:\w+[’']s )?(?:grant|award|allowable|period|start|beginning|effective))\b/i;
/** Words for a problem found: weaker, since background text uses them too. */
const PROBLEM =
  /\b((?:more|less|greater|higher|lower) than the (?:amount|total|balance|sum)|errors?|exceptions?|deficienc\w*|weakness\w*|discrepanc\w*|overpa\w+|underpa\w+|(?<!met or )exceeded(?! (?:the )?\$?[\d,]+ (?:threshold|limit))(?! (?:the )?\$(?:25|30),000\b)|questioned costs?|outside (?:of )?the|prior to the (?:start|beginning)|after the (?:\w+ )?(?:end|deadline|period|grant|award|due|required|liquidation)|excess(?:ive)?|in excess of|greater than|more than \d|beyond|obsolete|incomplete|wrong|lapse|never|unreconciled|unresolved|unapproved|undocumented|unreported|delinquent|backlog|below the|less than|higher than|lower than|rather than|varied by|misstat\w+|misclassif\w+|should have been|(?:could|can|should) be improved|needs? improvement|fictitious|fictious|bypass\w*|sole source|single source|unauthorized|fraud\w*|falsified|underreported|overdrawn|overdrew|overcharg\w+|did not agree|does not agree|differences?|variances?|duplicat\w+|closed grant|time limit|cannot demonstrate|problems? with|issues? with|identified (?:problems|issues|errors|exceptions|deficiencies|noncompliance)|ultimately (?:submitted|filed|reported|paid))\b/i;
/** The weakest signs, used when nothing else is found. */
const WEAK = /\b(not|no|instances?|without|continues? to|making progress)\b/i;
/** A rule or a recommendation rather than an observation. */
const RULE =
  /\b(C\.?F\.?R\.?|U\.S\.C|USC|Uniform Guidance|requires?|mandates?|stipulates?|must|shall|we recommend|recommends?|Compliance Supplement|is responsible for|are responsible for|may only|is required to|are required to|should(?! have)|may not|cannot exceed|is required|are required|AICPA|Audit Guide|definitions?|allows?|permits?|is allowed|are allowed|will (?:not )?be (?:recouped|returned|disallowed|required|subject))\b/i;
/** What auditors did, without what they found: "Auditors selected a random sample of ...". */
const METHOD = new RegExp(
  `^(?:[^,]{0,200},\\s*)?(?:(?:[Aa]uditors|[Ww]e|[Tt]he audit|[Aa]udit procedures|[Oo]ur (?:audit|testing|procedures)|[Tt]he [Oo]ffice of the [Ss]tate [Aa]uditor|[Ss]taff)|[A-Z]{2,5}(?: staff)?)\\b[^.]{0,40}?\\b(?:selected|tested|reviewed|performed|examined|obtained|requested|compared|sampled|analy[sz]ed|inquired|include[sd]?|made inquir\\w*)\\b`,
);
const RESULT =
  /\b(?:found|noted|revealed|disclosed|showed|concluded|observed)\b|\b(?:identified|determined|indicated)\b(?!\s+by\b)/i;
/** A description of how a process works: "notices are issued if the revalidation has not been initiated". */
const CONDITIONAL =
  /\b(?:if|when|unless|until) (?:the |a |an )?[\w\s-]{0,40}?(?:has|have|is|are|was|were|does|do) not\b|^To the extent\b/i;
/** How a program or process works, rather than what went wrong. */
const DESCRIPTIVE =
  /\b(?:as opposed to|in the same manner|is designed to|are designed to|is an? (?:entitlement|formula|block|reimbursement)|administers the|is administered by|is responsible for|uses a|operates a|(?:activities|procedures|responsibilities|controls|steps)(?: performed by [\w\s]{1,40})? include\b|not limited to|it is (?:our|the) understanding|has an? (?:system check|automated check|edit check|control|process|system) (?:to|that|which)|^To comply with|^Once\b|relies on|is intended to|generates|^Due to the nature|^In the prior (?:year|audit)|(?:is|are) to be|(?:is|are) communicated|has designated|(?:grantees?|recipients?|states?) may (?!not)\w+|may assume)\b/i;
/** A rule quoted from the regulations or the Compliance Supplement. */
const CITED_RULE =
  /^(?:(?:Per|According to|Under|In accordance with|As stated in) (?:the )?(?:\d{4} )?(?:OMB|Compliance Supplement|\d+ C\.?F\.?R|federal (?:regulations?|requirements?)|Uniform Guidance)|Federal (?:guidelines|regulations|requirements|law) (?:do|does) not require)/i;
/** A clean result: "did not note any differences", "no exceptions were noted". */
const CLEAN_RESULT =
  /\b(?:all (?:files|items|cases|samples|transactions)[\w\s]{0,30} were (?:reviewed|approved|completed|supported)|did not (?:note|identify|find|detect|observe) any|(?:did not|do not) (?:note|identify|find|detect|observe) (?:\w+ )?(?:errors|exceptions|differences|issues|instances of noncompliance)|did not identify (?:any )?questioned costs|no (?:substantive |material |significant )?(?:exceptions|errors|differences|instances of noncompliance|issues|questioned costs) were (?:noted|identified|found)|operating as designed|noncompliance was not noted|(?:is|are|was|were) not material|no possibility of error|did not (?:meet|exceed|reach) the \$?[\d,]+(?: \w+){0,3} threshold|without exception|found no (?:errors|exceptions|instances))\b/i;
/** A consequence or an explanation rather than what happened. */
const EFFECT =
  /^(?:Without|By not|Failure to|Failing to|If|Unless|As a result|This (?:could|may|increases))\b|\b(?:increases? the risk|could (?:potentially )?result|may (?:potentially )?result|could (?:potentially )?lead|may (?:potentially )?lead|risk that|could place|could incur|could be subject|(?:could|may) subject)\b/i;
/** A cause, which the summary leaves out: "these errors were caused by management oversight". */
const CAUSE =
  /\b(?:(?:was|were|is|are) (?:caused|due) (?:by|to)|[Bb]ased on discussions? with (?:management|staff|personnel)|led to|(?:was|were) the result of|resulted from|attributable to)\b/;
const INTRO = /:\s*$/; // "we noted the following:" introduces a list
const SAMPLE =
  /\b\d+\s*(?:\(\d+(?:\.\d+)?%?\)\s*)?(?:of|out of)\s+(?:the\s+)?\d[\d,]*\b|\$[\d,]{4,}/;

/** Names of individuals: honorifics, and the contact names a report's header carries. */
export const TITLE_NAME = /\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+[A-Z][a-z]+/;

export interface PickOptions {
  personNames?: string[]; // contact names from the audit's FAC header, never to be repeated
}

export const hasPersonName = (s: string, names: string[]): boolean =>
  TITLE_NAME.test(s) ||
  names.some((n) => {
    const parts = n
      .replace(/\b[A-Z]\.\s*/g, "")
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length < 2) return false;
    const [first, last] = [parts[0]!, parts[parts.length - 1]!];
    return (
      new RegExp(`\\b${esc(first)}\\s+(?:[A-Z]\\.\\s*)?${esc(last)}\\b`, "i").test(s) ||
      new RegExp(`\\b${esc(first.charAt(0))}\\.\\s*${esc(last)}\\b`).test(s)
    );
  });

export interface Statement {
  sentences: string[];
  alternatives: string[][]; // other sentences that state a problem (with any list intro), in order
  how: string; // "lead" (the condition's first sentence), "tier1".."tier6", or "none"
  more: boolean; // the auditor listed further items that the summary leaves out
}

const ITEM = /^(?:•|-\s|For (?:each of )?(?:the )?\w+ (?:\(\d+\) )?(?:out )?of)/;

/** The sentences that state what happened: the condition's statement, and its sample result. */
export function pickStatement(c: Condition, opts: PickOptions = {}): Statement {
  const names = opts.personNames ?? [];
  const all = sentences(c.body);
  const usable = all.filter(
    (s) =>
      !s.startsWith(HEAD_MARK) &&
      !hasPersonName(s, names) &&
      wordCount(s) >= 5 &&
      (s.match(/\b[a-z]{3,}\b/g) ?? []).length >= 3 &&
      // A table's header and rows, flattened, read like a sentence but state nothing.
      !/(?:^|:\s*)(?:Transactions?|Items?|Samples?|Cases?|Reports?) Tested\b/i.test(s) &&
      // Header fields run into the text.
      !/\b(?:statistically valid|Type of Finding:|Federal Awarding Agency:|Assistance Listing Number:)/i.test(
        s,
      ) &&
      !/(?:[$(]?\d(?:[\d,.]*\d)?%?\)?\s+){3,}[$(]?\d/.test(s),
  );
  if (usable.length === 0) return { sentences: [], how: "none", more: false, alternatives: [] };
  // Program and agency names ("Lack of Child Care for ...") are not observations.
  const bare = (s: string): string =>
    s.replace(/\b[A-Z][\w’'-]*(?:\s+(?:of|for|and|the|to|in|on|&)?\s*[A-Z][\w’'-]*)+/g, "X");
  const neg = (s: string): boolean => NEG.test(bare(s));
  const problem = (s: string): boolean => PROBLEM.test(bare(s));
  const clean = (s: string): boolean =>
    !RULE.test(s) &&
    !DESCRIPTIVE.test(s) &&
    !EFFECT.test(s) &&
    !CAUSE.test(s) &&
    !CLEAN_RESULT.test(s) &&
    !CONDITIONAL.test(s) &&
    !(METHOD.test(s) && !RESULT.test(s));
  // "However, some of these ..." after a list item qualifies that item (review round 2: Oklahoma
  // 2024-051 took the caveat for 10 of 17 households as the finding). It isn't the problem.
  const caveat = (s: string): boolean => {
    // "However, some of these ..." points back at the item; "However, no funds were expended"
    // after an item states the problem itself.
    if (
      !/^(?:However|But|Yet|Instead),?\s+(?:(?:some|many|most|all|none|each|one|two|several) of )?(?:these|those|they|them|this|it|such)\b/i.test(
        s,
      )
    )
      return false;
    const at = usable.indexOf(s);
    const listed = (x: string | undefined): boolean =>
      x !== undefined &&
      // An item, or a sentence an inline "o" item runs into ("... costs. o For 10 of 17 ...").
      (ITEM.test(x) || /^(?:o|•|-)\s+/.test(x) || /[.:;]\s+o\s+[A-Z]/.test(x));
    return listed(usable[at - 1]) || listed(usable[at - 2]);
  };
  const tiers: ((s: string) => boolean)[] = [
    (s) => clean(s) && INTRO.test(s) && (neg(s) || problem(s)) && wordCount(s) >= 6,
    (s) => clean(s) && /^(?:However|But|Yet|Instead),?\s/.test(s) && (neg(s) || problem(s)),
    (s) => clean(s) && neg(s),
    (s) => clean(s) && problem(s),
    (s) => clean(s) && SAMPLE.test(s),
    (s) =>
      !EFFECT.test(s) &&
      !CLEAN_RESULT.test(s) &&
      !CONDITIONAL.test(s) &&
      !DESCRIPTIVE.test(s) &&
      !CITED_RULE.test(s) &&
      neg(s),
    (s) => clean(s) && WEAK.test(s),
    clean,
  ];
  const notCaveat = tiers.map((tier) => (s: string) => !caveat(s) && tier(s));
  let i = -1;
  let how = "lead";
  const first = firstOf(usable);
  if (c.source === "Virginia header" && !RULE.test(first)) i = 0;
  else if (c.source !== "first statement" && clean(first) && (neg(first) || problem(first))) i = 0;
  for (const [k, tier] of notCaveat.entries()) {
    if (i >= 0) break;
    i = usable.findIndex(tier);
    how = `tier${k + 1}`;
  }
  if (i < 0) [i, how] = [0, "tier7"];
  const out = [itemAt(usable, i)];
  // An item of a list is read with the sentence that introduces it ("OSA ... found:").
  const prev = usable[i - 1];
  if (prev && INTRO.test(prev) && wordCount(prev) <= 25 && clean(prev)) out.unshift(prev);
  const at = usable.indexOf(lastOf(out));
  const next = usable[at + 1];
  if (INTRO.test(lastOf(out))) {
    if (
      next &&
      wordCount(next) >= 5 &&
      /^[A-Z•\d("“]/.test(next) &&
      !/^(?:Transactions? Tested|See)\b/i.test(next) &&
      // An item that restates the rule ("Applications must include ...") is not what happened.
      !/\b(?:must|shall|should(?! have)|requires|(?:is|are|was|were) required to)\b/.test(next) &&
      !EFFECT.test(next) &&
      !CAUSE.test(next)
    )
      out.push(next);
  } else if (
    next &&
    SAMPLE.test(next) &&
    !SAMPLE.test(firstOf(out)) &&
    clean(next) &&
    !ITEM.test(firstOf(out))
  )
    out.push(next);
  // Further items the auditor listed: the summary marks that it gives only the first.
  const lastAt = usable.indexOf(lastOf(out));
  const listed = out.some((s) => INTRO.test(s) || ITEM.test(s) || /^[A-Za-z][.)]\s/.test(s));
  const more =
    listed &&
    usable
      .slice(lastAt + 1, lastAt + 6)
      .some(
        (s) =>
          ITEM.test(s) || ((NEG.test(s) || PROBLEM.test(s)) && !RULE.test(s) && !EFFECT.test(s)),
      );
  const alternatives = usable
    .map((s, k) => ({ s, k }))
    .filter(({ s }) => !out.includes(s) && clean(s) && !caveat(s) && (neg(s) || problem(s)))
    .map(({ s, k }) => {
      const before = usable[k - 1];
      return before && INTRO.test(before) && wordCount(before) <= 25 && clean(before)
        ? [before, s]
        : [s];
    });
  return { sentences: out, how, more, alternatives };
}

// ---------------------------------------------------------------------------------------------
// 3. Rewrite in the third person and spell out the auditee, without adding facts.

function thirdPerson(s: string): string {
  return (
    s
      .replace(/\bWe\b/g, "Auditors")
      .replace(/\bwe\b/g, "auditors")
      .replace(/\bOur\b/g, "The")
      .replace(/\bour\b/g, "the")
      .replace(/\b(to|for|with|by|from) us\b/g, "$1 auditors")
      // Auditor-firm initials stand for the auditors (QA cities-b: "D&T selected the 5 ...").
      .replace(/\bD&T\b/g, "Auditors")
      // The schedule of expenditures of federal awards, in words (QA cities-a P13).
      .replace(
        /\b(?:the )?(draft |original |proposed agency )?SEFA\b/g,
        (_, kind: string | undefined) => `the ${kind ?? ""}schedule of federal awards`,
      )
  );
}

/** Aliases and citations in parentheses add words, not facts. Amounts and counts stay. */
function dropAsides(s: string): string {
  return s
    .replace(/\s*\((?:the |a )?["“]?[A-Z][\w&.'’/ -]{0,45}["”]?\)(?=[\s,.;:]|$)/g, (m) =>
      /\d{2,}|\$|%/.test(m) ? m : "",
    )
    .replace(/\s*\((?:[^()]|\([^()]*\))*(?:CFR|U\.S\.C|USC|§)(?:[^()]|\([^()]*\))*\)/g, "")
    .replace(/\s*\[[^\]]*\]/g, "");
}

const LEAD_INS =
  /^(?:Additionally|Specifically|However|Notwithstanding|In addition|Also|Further(?:more)?|Moreover|Lastly|Finally|Overall|Therefore|Thus|As (?:similarly |previously )?(?:noted|reported) in (?:the|our) (?:\d+ )?(?:prior|previous)(?: \d+)?(?: years?'?)?(?: single)? audits?(?: reports?)?|As noted in the prior audit),?\s+/i;

function tidy(s: string): string {
  return squash(
    s
      .replace(/^[•\-–—*·o]\s+/, "")
      .replace(/\s*•\s*/g, " ")
      .replace(/(^|[:;]\s+|\s)o\s+(?=[\dA-Z$])/g, "$1")
      // An inline "o" bullet before a lower-case item: "including: o four overpayments".
      .replace(/(^|[:;.]\s+)o\s+(?=[a-z\d$])/g, "$1")
      // "It was noted that ..." says who noticed: the auditors.
      .replace(
        /^It (?:was|is) (noted|observed|determined|found|identified) that\s+/i,
        "Auditors $1 that ",
      )
      // A footnote number glued to a word: "the 120 day deadline24 established".
      .replace(/(?<=[a-z]{4})\d{1,2}(?=\s+[a-z])/g, "")
      // "PR29– CDBG" spaced as a dash.
      .replace(/(\w)\s?([–—])\s(?=\w)/g, "$1 $2 ")
      .replace(
        /\s*\((?:the )?["“]?(?:office|department|division|agency|university|board|commission|authority|bureau|council|state|city|college)["”]?\)/g,
        "",
      )
      .replace(/\b(\w{4,}) \1\b/gi, "$1")
      .replace(LEAD_INS, "")
      .replace(/^(?:and|but),?\s+/i, "")
      .replace(/^\(?[a-z0-9]{1,2}[.)]\s+/, "")
      .replace(
        /,?\s+as (?:follows|shown|detailed|summarized|noted) (?:in |below)?(?:the )?(?:following |below )?(?:table|chart)?:?$/i,
        ":",
      )
      .replace(/,?\s+as follows:?$/i, ":")
      .replace(/,?\s*\(?\s*(?:but\s+)?(?:(?:is|are)\s+)?not limited to\s*\)?,?/gi, "")
      .replace(/(?<=[a-z][.,;])\d{1,2}(?=\s|$)/g, "")
      .replace(/(?<=[a-z])\.\d{2,3}(?:\([a-z0-9]\))*(?=[:\s,;]|$)/g, "")
      .replace(/^(?:19|20)\d{2},\s+/, "")
      .replace(/\s+([.,;:])/g, "$1"),
  );
}

/** Drop a closing parenthesis with no opening one (left by a cut, or in the source). */
function balance(s: string): string {
  let depth = 0;
  let out = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") {
      // "a)" and "2)" mark list items.
      if (depth === 0 && !/(?:^|[\s:;])(?:[a-z]|[ivx]{1,4}|\d{1,2})$/.test(out)) continue;
      if (depth === 0) {
        out += ch;
        continue;
      }
      depth--;
    }
    out += ch;
  }
  return out;
}

/** Spell out an acronym the auditor defined, e.g. "IDHS" from "Department of Human Services (IDHS)". */
export function acronymName(acr: string, text: string): string | null {
  if (!/^[A-Z]{2,7}$/.test(acr)) return null;
  const m = new RegExp(
    `([A-Z][\\w&’'.,-]*(?:\\s+[\\w&’'.,-]+){0,11})\\s*\\(["“]?${acr}["”]?\\)`,
  ).exec(text.replace(/\s+/g, " "));
  if (!m) return null;
  const words = capture(m, 1).split(" ");
  const small = new Set(["of", "and", "for", "the", "on", "in", "&", "to"]);
  for (let start = words.length - 1; start >= 0; start--) {
    const phrase = words.slice(start);
    const first = (w: string): string => w.replace(/^[^A-Za-z]+/, "").charAt(0);
    const strict = phrase
      .filter((w) => !small.has(w.toLowerCase()))
      .map(first)
      .join("");
    const loose = phrase
      .filter((w) => !["and", "the", "&"].includes(w.toLowerCase()))
      .map(first)
      .join("");
    if (
      (strict.toUpperCase() === acr || loose.toUpperCase() === acr) &&
      /^[A-Z]/.test(firstOf(phrase))
    )
      return phrase.join(" ").replace(/[,.]$/, "");
    if (strict.length > acr.length) break;
  }
  return null;
}

/** "The Department" spelled out from "Department of Public Safety (Department)". */
export function aliasName(alias: string, text: string): string | null {
  const m = new RegExp(
    `\\b(${alias}\\s+(?:of|for|on)\\s+[A-Z][^()\\n]{2,70}?)\\s*\\((?:the\\s+)?["“]?${alias}["”]?\\)`,
  ).exec(text.replace(/\s+/g, " "));
  return m ? capture(m, 1).trim() : null;
}

/** Acronyms readers know, or that name a form or a system rather than an agency. */
const KNOWN_ACRONYMS = new Set([
  "FFATA",
  "SNAP",
  "TANF",
  "CHIP",
  "WIC",
  "LIHEAP",
  "WIOA",
  "HOME",
  "FSRS",
  "SAM",
  "COVID",
  "SEFA",
  "CMS",
  "HUD",
  "FEMA",
  "USDA",
  "IT",
  "UEI",
  "FAIN",
  "CFR",
  "GAAP",
  "ACF",
  "SF",
  "FY",
  "FFY",
  "SFY",
  "HHS",
  "ARPA",
  "ARP",
  "ESSER",
  "CDBG",
  "MCO",
  "MCOs",
  "EBT",
  "PII",
  "SSA",
  "IRS",
  "AL",
  "ALN",
  "CFDA",
  "II",
  "III",
  "IV",
  "IDEA",
  "USDOL",
  "USDHHS",
  "USED",
  "OMB",
]);

function spellOut(s: string, text: string, budget: number): string {
  let out = s;
  const subj = /^(?:The\s+)?([A-Z][A-Za-z]+)\b/.exec(out);
  const tryReplace = (from: RegExp, to: string): void => {
    const next = out.replace(from, to);
    if (next !== out && wordCount(next) <= budget) out = next;
  };
  // The agencies the auditor abbreviated, each at its first mention, as the word budget allows.
  const seen = new Set<string>();
  for (const acr of s.matchAll(/\b([A-Z]{2,7})\b/g)) {
    const word = capture(acr, 1);
    if (KNOWN_ACRONYMS.has(word) || seen.has(word)) continue;
    seen.add(word);
    const at = out.search(new RegExp(`\\b${word}\\b`));
    if (at < 0) continue;
    const before = out.slice(0, at);
    const after = out.slice(at + word.length);
    // "4 DTSR’s": an acronym after a count is the thing counted; "ETA-9130" is a form's number.
    if (/\d\s*$/.test(before) || /^[-/]/.test(after)) continue;
    const name = acronymName(word, text);
    if (!name || wordCount(name) > 8) continue;
    // After an article the name takes its place: "the OSPS" -> "the Office ...", never "the the".
    const prev = /(?:^|\s)(\S+)\s*$/.exec(before)?.[1]?.toLowerCase() ?? "";
    const article = /^(?:the|a|an|its|their)$/.test(prev);
    // "the Medicaid RAC program", "conduct weekly BAM investigations": after a name used as an
    // adjective, or an adverb, "the" doesn't fit.
    const last = before.trim().split(/\s+/).at(-1) ?? "";
    if (!article && before.trim() !== "" && (/^[A-Z]/.test(last) || last.endsWith("ly"))) continue;
    tryReplace(new RegExp(`\\b${word}\\b`), article ? name : `the ${name}`);
  }
  if (
    subj &&
    /^(Department|Division|Office|Agency|Authority|Commission|Board|Bureau|Council)$/.test(
      capture(subj, 1),
    )
  ) {
    const name = aliasName(capture(subj, 1), text);
    if (name && wordCount(name) <= 9)
      tryReplace(new RegExp(`^(?:The\\s+)?${subj[1]}\\b(?!\\s+(?:of|for|on)\\b)`), `The ${name}`);
  }
  return out.replace(/(^|[.!?]\s+)the /, "$1The ").replace(/\bthe the\b/gi, "the");
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------------------------
// 4. Name the program.

/** Short names for the programs that carry most findings, by Assistance Listing number. */
const SHORT: Readonly<Record<string, string>> = {
  "93.778": "Medicaid",
  "93.775": "Medicaid",
  "93.777": "Medicaid",
  "93.767": "CHIP",
  "93.558": "TANF",
  "10.551": "SNAP",
  "10.561": "SNAP",
  "93.575": "Child Care and Development Fund",
  "93.596": "Child Care and Development Fund",
  "93.489": "Child Care and Development Fund",
  "93.568": "LIHEAP",
  "93.658": "Foster Care",
  "93.659": "Adoption Assistance",
  "93.667": "Social Services Block Grant",
  "93.563": "Child Support Services",
  "93.959": "Substance Abuse Block Grant",
  "93.958": "Community Mental Health Services Block Grant",
  "93.323": "Epidemiology and Laboratory Capacity",
  "93.268": "Immunization",
  "93.566": "Refugee and Entrant Assistance",
  "93.917": "HIV Care Formula Grants",
  "93.914": "HIV Emergency Relief",
  "93.686": "Ending the HIV Epidemic",
  "93.600": "Head Start",
  "17.225": "Unemployment Insurance",
  "17.258": "WIOA",
  "17.259": "WIOA",
  "17.278": "WIOA",
  "84.010": "Title I",
  "84.027": "Special Education",
  "84.173": "Special Education",
  "84.425": "Education Stabilization Fund",
  "84.126": "Vocational Rehabilitation",
  "84.367": "Supporting Effective Instruction",
  "84.048": "Career and Technical Education",
  "84.063": "Student Financial Assistance",
  "84.268": "Student Financial Assistance",
  "84.007": "Student Financial Assistance",
  "84.033": "Student Financial Assistance",
  "84.038": "Student Financial Assistance",
  "10.553": "Child Nutrition",
  "10.555": "Child Nutrition",
  "10.556": "Child Nutrition",
  "10.559": "Child Nutrition",
  "10.582": "Fresh Fruit and Vegetable Program",
  "10.557": "WIC",
  "10.558": "Child and Adult Care Food Program",
  "10.646": "Summer EBT",
  "14.218": "Community Development Block Grant",
  "14.228": "Community Development Block Grant",
  "14.239": "HOME",
  "14.871": "Housing Choice Vouchers",
  "14.879": "Housing Choice Vouchers",
  "20.205": "Highway Planning and Construction",
  "20.106": "Airport Improvement Program",
  "20.509": "Rural Area Formula Grants",
  "21.027": "State and Local Fiscal Recovery Funds",
  "21.019": "Coronavirus Relief Fund",
  "21.026": "Homeowner Assistance Fund",
  "21.023": "Emergency Rental Assistance",
  "97.036": "Disaster Grants",
  "97.067": "Homeland Security Grant Program",
  "12.401": "National Guard Operations and Maintenance",
  "15.605": "Fish and Wildlife",
  "15.611": "Fish and Wildlife",
  "16.575": "Crime Victim Assistance",
  // Long titles a word-count cut would leave mid-name (QA cities-a P10, cities-b).
  "93.391": "Public health crisis response",
  "66.468": "Drinking Water State Revolving Fund",
  "66.458": "Clean Water State Revolving Fund",
  "93.136": "Injury Prevention and Control",
  "93.354": "Public health crisis response",
};

export interface ProgramInfo {
  programs: Program[];
  clusters: string[];
  complianceRequirements?: string; // FAC's requirement letters, e.g. "ABE"
}

/** The words that count as naming one program: its full name, short name and acronym. */
function programTerms(p: Program, text: string): string[] {
  // The title and the name the auditee filed both name the program in the auditor's text.
  return [p.name, ...(p.filedName === undefined ? [] : [p.filedName])].flatMap((n) =>
    nameTerms(readableName(n), p.aln, text),
  );
}

function nameTerms(name: string, aln: string, text: string): string[] {
  const core = name
    .replace(/^COVID-19\s*[-–]?\s*/i, "")
    .replace(/\s*\(.*\)$/, "")
    .replace(/^FY\d+\s+/i, "");
  const terms = [name, core, SHORT[aln] ?? "", aln];
  const m = new RegExp(
    `${esc(core.slice(0, 30))}[^()]{0,60}\\(([A-Z][A-Za-z&/-]{1,12})\\)`,
    "i",
  ).exec(text);
  if (m) terms.push(capture(m, 1));
  for (const word of [
    "Medicaid",
    "SNAP",
    "TANF",
    "CHIP",
    "WIC",
    "LIHEAP",
    "WIOA",
    "HOME",
    "Head Start",
    "Title I",
  ])
    if (name.includes(word) || SHORT[aln] === word) terms.push(word);
  return terms.filter((t) => t.length >= 3);
}

export function namesProgram(sentence: string, info: ProgramInfo, text: string): boolean {
  const low = sentence.toLowerCase();
  const hit = (t: string): boolean =>
    t.length <= 6 && t === t.toUpperCase()
      ? new RegExp(`\\b${esc(t)}\\b`).test(sentence)
      : low.includes(t.toLowerCase());
  return (
    info.clusters.some((c) => hit(readableName(c).replace(/ Cluster$/i, ""))) ||
    info.programs.some((p) => programTerms(p, text).some(hit))
  );
}

/** A short label for the program, for a summary whose sentence does not name it. */
/** A long official name cut to its head: "FY22 Integrated HIV Program for Health Departments to …". */
function headOf(name: string): string {
  let n = name
    .replace(/^(?:(?:FY\s?\d{2,4}|\d{2,})\s+)+/i, "")
    .replace(/^COVID-?19:?\s*/i, "")
    .replace(/^[\s\-–—:]+/, "")
    .replace(/^COVID-19\s*[-–]?\s*/i, "")
    .replace(/\s+-\s+[A-Z]{2}[\w-]*\d[\w-]*$/, "");
  const dash = n.split(/\s+[-–]\s+/);
  if (dash.length > 1 && wordCount(firstOf(dash)) <= 6) n = firstOf(dash);
  if (wordCount(n) <= 7) return n;
  const words = n.split(" ");
  const k = words.findIndex((w, i) => i >= 3 && /^(?:to|for|under|in|through|with)$/i.test(w));
  let head = words.slice(0, k > 0 && k <= 7 ? k : 7);
  while (
    head.length > 2 &&
    /^(?:and|or|of|the|for|to|in|on|with|a|an|[A-Z][a-z]+,)$/.test(lastOf(head))
  )
    head = head.slice(0, -1);
  // A cut name doesn't end on half of a pair: "Control Research and State" loses "and State".
  if (
    head.length < words.length &&
    head.length > 4 &&
    /^(?:and|or)$/i.test(itemAt(head, head.length - 2))
  )
    head = head.slice(0, -2);
  // Nor inside a list: "Activities to Support State, Tribal, Local" stops before the list.
  const comma = head.findIndex((w) => w.endsWith(","));
  if (head.length < words.length && comma >= 2) head = head.slice(0, comma + 1);
  return head.join(" ").replace(/[,;:(]$/, "");
}

export function shortProgram(info: ProgramInfo): string {
  const shorts = [
    ...new Set(info.programs.map((p) => SHORT[p.aln] ?? headOf(readableName(p.name)))),
  ];
  if (shorts.length === 1) return firstOf(shorts);
  if (info.clusters.length === 1) return headOf(readableName(firstOf(info.clusters)));
  if (shorts.length === 2 && wordCount(shorts.join(" and ")) <= 8) return shorts.join(" and ");
  return `${shorts[0]} and other programs`;
}

// ---------------------------------------------------------------------------------------------
// 5. Assemble within the word limit.

/**
 * An abbreviation's periods stand in as DOT while clauses are dropped, so a clause pattern that
 * stops at a period doesn't stop inside "42 U.S. Code" and leave ".S. Code of Federal Regulations"
 * behind (QA states-b, Minnesota 2025-024).
 */
const guardAbbreviations = (s: string): string =>
  s.replace(ABBREV, (m) => m.replace(/\./g, DOT)).replace(/\b([A-Z])\.(?=[A-Z]\.)/g, `$1${DOT}`);
const unguard = (s: string): string => s.replace(new RegExp(DOT, "g"), ".");

/** Clauses that can go without changing what the sentence says happened. */
const PARENTHESIS = /\s*\([^()]*\)/g;
const OPTIONAL_CLAUSES: RegExp[] = [
  /^Based on (?:the |our )?(?:discussions?|inquir\w+|conversations?)(?: with [\w\s]{0,40})?,\s+/i,
  /(?:^|,\s+)because [^,]{5,200},\s+(?=[a-z])/i,
  /^(?:During|In|For) (?:the )?(?:state |federal )?(?:fiscal |calendar |audit |program )?(?:years?|period|FY|SFY)[^,]{0,40},\s+/i,
  // "During the testing of 60 payments, auditors noted that X" -> "Auditors noted that X"
  /^(?:During|In|Based on|Upon|As part of) (?:the |an? )?(?:audit |testing|testwork|test work|review|examination|analysis|procedures)(?:[^,]|,(?=\d)){0,240},\s+(?=auditors\b)/i,
  /,?\s+(?:as|which (?:is|are)) (?:required|stipulated|outlined|described|defined|detailed|noted|specified) (?:by|in|under) [^,;.]*(?=[,;.]|$)/gi,
  /,?\s+in accordance with [^,;.]*(?=[,;.]|$)/gi,
  /,?\s+pursuant to [^,;.]*(?=[,;.]|$)/gi,
  /,?\s+(?:per|under|in accordance with) (?:\d+ )?(?:U\.S\.C\.|CFR|C\.F\.R\.)[\s§\d.()a-z-]*?(?=[,;:]|\.\s|\.$|$)/gi,
  /,?\s+(?:per|under) (?:federal regulations?|Uniform Guidance|the Uniform Guidance)[^,;.]*(?=[,;.]|$)/gi,
  /,?\s+(?:as|which (?:is|was)) required(?=[,;.]|$)/gi,
  PARENTHESIS,
];

/**
 * Drop a parenthesis to save words, except one inside the subject, before the first verb, that
 * lists things ("Charges to Federal awards (Title IA, Special Education IDEA ...) for salaries
 * ... were not"): that one holds the programs the finding is about (review round 2, R2-I5).
 */
function dropParentheses(s: string): string {
  const verb = /\b(?:was|were|is|are|did|does|do|had|has|have|could|would)\b/.exec(
    s.replace(/\([^()]*\)/g, (m) => " ".repeat(m.length)),
  );
  const subjectEnd = verb ? verb.index : s.length;
  const names = (m: string): boolean => {
    const words = m
      .replace(/[()]/g, " ")
      .split(/\s+/)
      .filter((w) => /[A-Za-z]/.test(w));
    return (
      !/[\d$%]/.test(m) &&
      words.length >= 3 &&
      words.filter((w) => /^[A-Z]/.test(w)).length >= words.length * 0.6
    );
  };
  return s.replace(PARENTHESIS, (m, at: number) =>
    at < subjectEnd && m.includes(",") && names(m) ? m : "",
  );
}

function trimToFit(s: string, budget: number): { text: string; cut: boolean } {
  let t = s;
  for (const re of OPTIONAL_CLAUSES) {
    if (wordCount(t) <= budget) break;
    t = squash(re === PARENTHESIS ? dropParentheses(t) : t.replace(re, ""));
  }
  if (wordCount(t) <= budget) return { text: t, cut: false };
  // Still too long: keep the opening words, preferably up to a clause break, and mark the cut
  // with "…", so nothing reads as complete that the auditor said more about.
  const words = t.split(/\s+/);
  let n = budget;
  for (let k = budget; k >= Math.ceil(budget * 0.6); k--) {
    if (
      /[,;]$/.test(itemAt(words, k - 1)) ||
      /^(?:and|but|which|because|including)$/i.test(words[k] ?? "")
    ) {
      n = k;
      break;
    }
  }
  let out = words
    .slice(0, n)
    .join(" ")
    .replace(/[,;:(–—-]+$/, "");
  out = out.replace(
    /\s+(?:and|or|of|the|a|an|to|for|in|on|by|with|that|which|from|at|as|was|were|is|are)$/i,
    "",
  );
  return { text: `${out}…`, cut: true };
}

/** Words that say something went wrong; the final check that a summary states a problem. */
const STATES_PROBLEM =
  /\b(?:not|no|never|neither|nor|without|over the (?:limit|cap|maximum|allowed|allowable|threshold|budget|amount)|beyond|below|above the|more than|less than|instead of|cannot|unable|incomplete|wrong|lobbying|duplicat\w*|expired|fictitious|fictious|ineligible|unallowable)\b/i;
const signals = (s: string): boolean => NEG.test(s) || PROBLEM.test(s) || STATES_PROBLEM.test(s);

/** Problems named outright: a sentence picked from later in the condition must name one. */
const STRONG_PROBLEM =
  /\b(?:defect\w*|deceased|date of death|than (?:they|he|she|it|the \w+) (?:were|was) eligible|overpa\w+|underpa\w+|overstat\w+|understat\w+|over-?reported|under-?reported|errors?|exceptions?|deficienc\w+|weakness\w*|discrepanc\w+|questioned costs?|duplicat\w+|misstat\w+|misclassif\w+|ineligible|unallowable|unsupported|unauthorized|unreconciled|unapproved|undocumented|unreported|delinquent|excess(?:ive)?|in excess of|outside (?:of )?the|noncomplian\w*|non-complian\w*|incomplete|inaccura\w+|incorrect\w*|improper\w*|inappropriate\w*|insufficient\w*|inadequate\w*|erroneous\w*|fraud\w*|fictitious|overdr\w+|untimely|missing|never|wrong\w*|should have been|instead of|rather than|differences?|variances?|did not agree|does not agree)\b/i;
/** Program and agency names ("Lack of Child Care for ...") are not observations. */
const bareNames = (s: string): string =>
  s.replace(/\b[A-Z][\w’'-]*(?:\s+(?:of|for|and|the|to|in|on|&)?\s*[A-Z][\w’'-]*)+/g, "X");
const strict = (s: string, label: string): boolean => {
  const b = bareNames(s.startsWith(`${label}: `) ? s.slice(label.length + 2) : s);
  return signals(b) || STRONG_PROBLEM.test(b);
};
/** A sentence that reports what happened, in the past tense. */
const PAST =
  /\b(?:did|was|were|had|could|failed|lacked|noted|found|identified|disclosed|revealed|determined|observed|charged|paid|reported|submitted|made|received|issued|incurred|claimed|drew|drawn|used|exceeded|completed|performed|approved|reviewed|obtained|provided|maintained|calculated|recorded|included|omitted|retained|documented|conducted|monitored|verified|expended|spent|allocated|billed|reimbursed|transferred|awarded|requested|occurred|resulted|continued|understated|overstated|entered|held|underreported|overreported|misreported|appears)\b/i;
/** A present-tense statement of a gap in controls: "the Department does not have ...". */
const CONTROL_GAP =
  /\b(?:(?:does|do) not (?:have|maintain|perform|require|ensure|agree|track|alert|consider|take into consideration|reconcile|document|monitor|review|verify|retain|obtain|follow|comply|identify|report)|(?:does|do) not receive|(?:has|have) no|no (?:\w+ )?(?:procedures?|process(?:es)?|controls?|control system|documentation|evidence|mechanism|review|policy|policies)|(?:is|are) (?:insufficient|inadequate|not (?:(?:adequately|properly|consistently|always|timely) )?(?:sufficient|adequate|consistent|subject to|in compliance|compliant|designed|operating|reconciled|reviewed|documented|supported|accurate|complete|timely|properly|tracked|monitored|maintained|performed|retained|reported|completed)|lacking|missing|unallowable|incorrect|inaccurate|understated|overstated)|improperly|incorrectly|exceptions?|remains? (?:un\w+|outstanding|open)|weakness\w* remain|undocumented|informal)\b/i;
/** A list's introduction without its items ("Auditors noted the following errors.") says nothing. */
const BARE_INTRO = /\b(?:the following|as follows)\b[^.:;]{0,60}[.…:]$/i;
const LIST_NOUNS =
  /\b(?:errors?|exceptions?|deficienc\w+|noncomplian\w+|non-complian\w+|issues?|weakness\w*|problems?|findings?|instances?|discrepanc\w+|variances?|differences?|defects?)\b/gi;
/** "Auditors noted the following errors." states nothing until its items are read. */
const bareIntro = (s: string): boolean => {
  if (!BARE_INTRO.test(s)) return false;
  const rest = s.replace(LIST_NOUNS, "");
  return !signals(rest) && !STRONG_PROBLEM.test(rest);
};

/** A hard cut at the budget, with "…". */
function hardCut(t: string, budget: number): string {
  let out = t
    .split(/\s+/)
    .slice(0, budget)
    .join(" ")
    .replace(/[,;:(–—-]+$/, "");
  out = out.replace(
    /\s+(?:and|or|of|the|a|an|to|for|in|on|by|with|that|which|from|at|as|was|were|is|are)$/i,
    "",
  );
  return `${out}…`;
}

/** Trim to the budget, but never keep only an opening that drops what went wrong. */
function fitSafely(body: string, budget: number): { text: string; cut: boolean } {
  const first = trimToFit(body, budget);
  if (!first.cut || signals(first.text.replace(/…$/, "")) || !signals(body)) return first;
  // The cut fell before the problem: cut at the word limit instead of a clause break, after
  // taking out the optional clauses.
  let reduced = body;
  for (const re of OPTIONAL_CLAUSES) reduced = squash(reduced.replace(re, ""));
  for (const t of [reduced, body]) {
    const hard = hardCut(t, budget);
    if (signals(hard)) return { text: hard, cut: true };
  }
  // "X; however, Y" and "While X, Y": the auditor's point is the main clause, Y.
  const main =
    /[;,]\s*however,?\s+(.+)$/i.exec(body)?.[1] ??
    /^(?:While|Although|Though|Even though)\b(?:[^,]|,(?=\d))+,\s+(.+)$/i.exec(body)?.[1] ??
    /,\s+and\s+(auditors\s+(?:noted|found|identified|determined)\b.+)$/i.exec(body)?.[1];
  if (main && signals(main)) {
    const m = trimToFit(main.charAt(0).toUpperCase() + main.slice(1), budget);
    if (signals(m.text.replace(/…$/, ""))) return m;
  }
  // Drop an opening clause ("Upon review of ..., ") unless it carries a count or amount.
  const open =
    /^((?:Upon|During|In|Based|While|Through|After|As part of|When|Within|From|Of|Throughout|Following|To (?:obtain|determine|test|verify|assess|evaluate))\b[^,]{0,140}),\s+(?=[A-Za-z])/.exec(
      body,
    );
  if (
    open &&
    !/\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|all|none|each)\b/i.test(
      capture(open, 1),
    )
  ) {
    const second = trimToFit(body.slice(open[0].length), budget);
    if (!second.cut || signals(second.text.replace(/…$/, ""))) return second;
  }
  return first;
}

/** Opens by pointing back at a sentence the summary doesn't show: "These procedures were ...". */
const POINTS_BACK = /^(?:This|These|That|Those|They|Them|It|Its|Such)\b/;

/**
 * A summary that points at something it doesn't show (QA states-a row 11, cities-a M16, states-b
 * Maine, Missouri and New Hampshire rows): a pronoun with nothing before it, "the following"
 * with no list, "this requirement" that names none, a list marker left at the end, or a sentence
 * that starts in lower case (two list items run together).
 */
export function dangling(summary: string, label: string): boolean {
  const body = summary.startsWith(`${label}: `) ? summary.slice(label.length + 2) : summary;
  if (POINTS_BACK.test(body)) return true;
  // "... the following errors: These errors occurred due to ...": the list's first item is missing.
  if (/:\s+(?:This|These|They|It|Such|Those)\b/.test(body)) return true;
  // A list item with no subject: "Incorrectly excluded $256 of expenditures ...".
  if (/^[A-Z][a-z]+ly [a-z]+ed\b/.test(body)) return true;
  if (/\bthe following\b(?![^.…]*:)/i.test(body)) return true;
  // "that" is left out: "documentation that reports were reviewed" is a conjunction.
  const ref = /\b(?:this|these|those) (requirement|report)s?\b/i.exec(body);
  if (ref && !new RegExp(`\\b${ref[1]}`, "i").test(body.slice(0, ref.index))) return true;
  if (/[:;]\s*(?:[a-z]|[ivx]{1,4})[.)]$/.test(body) || /\(E\.g\.$/i.test(body)) return true;
  const plain = guardAbbreviations(body).replace(
    /\b(?:e\.g|i\.e|etc|vs|approx|est|no|nos)\.\s/gi,
    "",
  );
  if (/\.\s+[a-z]/.test(plain)) return true;
  if (/:\s+(?:to|of|in|for|and|or|with|the)\b/.test(plain)) return true;
  return false;
}

export interface Built {
  summary: string;
  source: ConditionSource;
  how?: string;
  cut: boolean;
  prefixed: boolean;
}

export function buildSummary(raw: string, info: ProgramInfo, opts: PickOptions = {}): Built {
  const c = findCondition(raw);
  const label = shortProgram(info);
  if (c.source === "confidential")
    return {
      summary: `${label}: The auditor withheld this finding's details as confidential and gave them to the auditee separately.`,
      source: c.source,
      cut: false,
      prefixed: true,
    };
  if (c.source === "cross-reference") {
    const ref = /Finding\s+(\d{4}-\d+)\.?\s*$/i.exec(c.body);
    return {
      summary: `${label}: The auditor reports this finding in a separate report${ref ? `, as finding ${ref[1]}` : ""}.`,
      source: c.source,
      cut: false,
      prefixed: true,
    };
  }
  const st = pickStatement(c, opts);
  const prep = (xs: string[]): string[] =>
    xs.map((x) => tidy(dropAsides(thirdPerson(x)))).filter((x) => x.length > 0);
  const picked = prep(st.sentences);
  // Nothing that reads as a statement (a table, a list of numbers): say so rather than guess.
  const tokens = picked.join(" ").split(/\s+/).filter(Boolean);
  const prose = (picked.join(" ").match(/\b[a-z]{3,}\b/g) ?? []).length;
  const numeric = tokens.filter((t) => /^[$(]?[\d,.%-]+\)?$/.test(t)).length;
  const unreadable = (): Built => ({
    summary: `${label}: The auditor's statement of this finding is in a table or format that could not be summarized; the official report gives the details.`,
    source: c.source,
    how: "unreadable",
    cut: false,
    prefixed: true,
  });
  if (picked.length === 0 || prose < 4 || numeric > tokens.length * 0.4) return unreadable();

  const assemble = (given: string[], more: boolean): Built => {
    // "The testing disclosed the following exceptions: The testing disclosed that ..." says the
    // same thing twice; the item alone says it (QA states-c 28).
    // A page-break "(continued)" before the lead-in doesn't count (Pennsylvania 2025-014).
    const opening = (x: string): string =>
      x
        .replace(/^\([^)]*\)\s*/, "")
        .split(/\s+/)
        .slice(0, 3)
        .join(" ")
        .toLowerCase();
    const sents =
      given.length > 1 &&
      INTRO.test(firstOf(given)) &&
      opening(firstOf(given)) === opening(itemAt(given, 1))
        ? given.slice(1)
        : given;
    const named = sents.some((x) => namesProgram(x, info, raw));
    const prefix = named ? "" : `${label}: `;
    const budget = MAX_WORDS - wordCount(prefix);
    let body = sents.join(" ");
    if (sents.length > 1 && wordCount(body) > budget && !INTRO.test(firstOf(sents)))
      body = firstOf(sents);
    const fitted = fitSafely(guardAbbreviations(body), budget);
    let text = unguard(fitted.text);
    let cut = fitted.cut;
    if (!cut) text = spellOut(text, raw, budget);
    text = balance(text)
      .replace(/[:;,]\s*$/, "")
      .replace(/\s+([.,;:])/g, "$1")
      .replace(/(?<=[a-z])\.\d{1,2}…$/, "…")
      .replace(/[;,]\s*(?:and|or)\.?$/i, ".")
      // A list marker left at the end ("... requests. b.") or a year left at the start.
      .replace(/(?<=[.;])\s+[a-z][.)]$/, "")
      .replace(/^(?:19|20)\d{2},\s+/, "");
    if (more && !cut) {
      text = `${text.replace(/[.]$/, "")}…`;
      cut = true;
    }
    if (!/[.…!?]$/.test(text)) text += ".";
    text = text.replace(/\.\.$/, ".").replace(/[:;,.]…$/, "…");
    // A closing "auditors identified the following." without its items adds nothing.
    const tail = /(?<=[.])\s+[^.]*\b(?:the following|as follows)\b[^.:;]{0,60}[.…:]$/i.exec(text);
    if (tail && tail.index > 0 && bareIntro(tail[0].trim())) {
      text = `${text.slice(0, tail.index).replace(/\.$/, "")}…`;
      cut = true;
    }
    return {
      summary: `${prefix}${cap(text)}`,
      source: c.source,
      how: st.how,
      cut,
      prefixed: !named,
    };
  };

  const first = assemble(picked, st.more);
  // A sentence picked from later in the condition must state the problem once program and agency
  // names are set aside, and a list's introduction must come with its first item.
  // "The following deficiencies were noted: <item>" must state a problem in the item itself.
  const items = (s: string): string =>
    s.replace(
      /\b(the following(?:\s+[\w-]+){0,2}?\s+)(errors?|exceptions?|deficienc\w+|noncomplian\w+|issues?|weakness\w*|problems?|findings?|instances?|discrepanc\w+|variances?|differences?|defects?)\b/gi,
      "$1",
    );
  const ok = (b: Built, lead: boolean): boolean =>
    !bareIntro(b.summary) &&
    !dangling(b.summary, label) &&
    // A sentence cut before its complement ("Variances identified on each report are.").
    !/\b(?:are|is|was|were)[.…]$/.test(b.summary) &&
    (lead
      ? signals(items(b.summary))
      : strict(items(b.summary), label) &&
        !CITED_RULE.test(b.summary.replace(/^[^:]{1,80}:\s/, "")) &&
        !/\b(?:must|shall)\b/i.test(b.summary) &&
        // Regulation text run together ("discrepancies.2 and 273.2 and; and If ...").
        !/[;:]\s*(?:and|or)\s+If\b|[a-z]\.\d+ and\b/.test(b.summary) &&
        // A present-tense sentence from later in the condition is usually background or the
        // rule; take it only when it states a gap in controls.
        (PAST.test(b.summary.replace(/^[^:]{1,80}:\s/, "")) || CONTROL_GAP.test(b.summary)));
  if (ok(first, st.how === "lead")) return first;
  // The pick states no problem (background, a cut before the problem): use the next sentence
  // in the condition that does.
  for (const alt of st.alternatives) {
    const b = assemble(prep(alt), false);
    if (ok(b, false)) return { ...b, how: `${st.how}+alt` };
  }
  // No sentence states what went wrong in a form that fits: say what kind of finding it is,
  // without guessing at the condition.
  const reqs = requirementNames(info.complianceRequirements ?? "")
    .map((r) => r.toLowerCase())
    .slice(0, 2);
  const kind = reqs.length ? `${reqs.join(" and ")} ` : "";
  return {
    summary: `${label}: Auditors reported a${/^[aeiou]/i.test(kind) ? "n" : ""} ${kind}finding; its condition could not be summarized reliably, so see the official report.`,
    source: c.source,
    how: "generic",
    cut: false,
    prefixed: true,
  };
}
