// The number check (docs/PROJECT.md: "Ask AI can't invent numbers"). Every number in the model's
// answer must be one the tools returned, allowing rounding ("$82.2 billion" for 82,183,758,000,
// "14,000" for 14,177) and unit words ("billion", "$1.2B", "4.3%" for 4.3 or 0.043). Years must be
// years the tools returned; small counts (up to ten) and the day of a date are allowed. Links are
// kept only when the tools returned their address, so every link goes to a page the answer used.

export interface NumberToken {
  /** The text as written: "$82.2 billion". */
  raw: string;
  /** In plain units: dollars, a count, or percentage points for a percent. */
  value: number;
  /** Half the last written digit, in plain units: how far rounding can have moved it. */
  tolerance: number;
  kind: "amount" | "percent" | "year" | "ordinal" | "small" | "day";
}

const SCALE: Record<string, number> = {
  thousand: 1e3,
  k: 1e3,
  million: 1e6,
  m: 1e6,
  mn: 1e6,
  billion: 1e9,
  b: 1e9,
  bn: 1e9,
  trillion: 1e12,
  t: 1e12,
  tn: 1e12,
};

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
};

const MONTH =
  /(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s$/i;

/** Plain text for checking: no link targets, no thin spaces, no "K–12", years like "2024-25" spelled out. */
export function checkable(text: string): string {
  return (
    text
      .replace(/[\u00a0\u202f\u2009]/g, " ")
      .replace(/[\u2212\u2013\u2014]/g, "-")
      // Markdown links: only the words are read.
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      // Bare addresses and site paths carry no figures.
      .replace(/https?:\/\/\S+/g, " ")
      .replace(/(^|\s)\/[a-z0-9\-/]*\/?/gi, "$1")
      .replace(/\bK-12\b/gi, "K to twelve")
      // "2024-25" is a span of two years.
      .replace(
        /\b((?:19|20)\d{2})[-/](\d{2})\b/g,
        (_m, a: string, b: string) => `${a} to ${a.slice(0, 2)}${b}`,
      )
  );
}

const NUMBER =
  /(\$\s?)?(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:(st|nd|rd|th)\b|\s?(thousand|million|billion|trillion)\b|(bn|mn|k|m|b|t)(?![a-z]))?(\s?%|\s?percent\b|\s?per cent\b|\s?percentage points?\b)?/gi;

const WORDED =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred)\s(thousand|million|billion|trillion)\b/gi;

/** Every number in a text, read as the reader would. */
export function extractNumbers(input: string): NumberToken[] {
  const text = checkable(input);
  const out: NumberToken[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const [raw, dollar, whole = "", frac, ordinal, word, letter, pct] = m;
    const digits = whole.replace(/,/g, "");
    const decimals = frac?.length ?? 0;
    const n = Number(frac === undefined ? digits : `${digits}.${frac}`);
    if (!Number.isFinite(n)) continue;
    const unit = (word ?? letter ?? "").toLowerCase();
    const scale = SCALE[unit] ?? 1;
    // Trailing zeros of a whole number written out in full are rounding too: "14,000".
    const zeros = decimals === 0 && scale === 1 ? (/0+$/.exec(digits)?.[0].length ?? 0) : 0;
    const roundTo =
      decimals > 0 ? 10 ** -decimals : 10 ** Math.min(zeros, Math.max(0, digits.length - 2));
    const tolerance = 0.5 * roundTo * scale;
    const value = n * scale;
    const before = text.slice(Math.max(0, (m.index ?? 0) - 12), m.index ?? 0);
    let kind: NumberToken["kind"];
    if (pct !== undefined) kind = "percent";
    else if (ordinal !== undefined) kind = "ordinal";
    else if (dollar !== undefined || unit !== "" || whole.includes(",") || decimals > 0)
      kind = "amount";
    else if (n >= 1800 && n <= 2100) kind = "year";
    else if (n <= 31 && MONTH.test(before)) kind = "day";
    else if (n <= 10) kind = "small";
    else kind = "amount";
    out.push({
      raw: raw.trim(),
      value,
      tolerance: kind === "percent" ? 0.5 * (decimals > 0 ? 10 ** -decimals : 1) : tolerance,
      kind,
    });
  }
  for (const m of text.matchAll(WORDED)) {
    const n = WORD_NUMBERS[(m[1] ?? "").toLowerCase()] ?? 0;
    const scale = SCALE[(m[2] ?? "").toLowerCase()] ?? 1;
    out.push({ raw: m[0], value: n * scale, tolerance: 0.5 * scale, kind: "amount" });
  }
  return out;
}

/** What the tools returned, as numbers an answer may use. */
export interface Allowed {
  values: number[];
  years: Set<number>;
  links: Set<string>;
}

/** Collects every number, year and link in the tool results (and in any extra trusted text). */
export function allowedFrom(
  results: readonly unknown[],
  extraText: readonly string[] = [],
): Allowed {
  const values: number[] = [];
  const years = new Set<number>();
  const links = new Set<string>();
  const fromText = (s: string) => {
    if (/^(https:\/\/|\/)[^\s]*$/.test(s)) {
      links.add(s);
      return;
    }
    for (const t of extractNumbers(s)) {
      values.push(Math.abs(t.value));
      if (t.kind === "year") years.add(t.value);
    }
  };
  const walk = (v: unknown, depth: number): void => {
    if (depth > 12) return;
    if (typeof v === "number" && Number.isFinite(v)) {
      values.push(Math.abs(v));
      if (Number.isInteger(v) && v >= 1800 && v <= 2100) years.add(v);
    } else if (typeof v === "string") fromText(v);
    else if (Array.isArray(v)) for (const x of v) walk(x, depth + 1);
    else if (v !== null && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        // Keys can be years too ("from_in_2024_dollars", price tables).
        for (const y of k.match(/\b(?:18|19|20)\d{2}\b|(?<=_)(?:18|19|20)\d{2}(?=_)/g) ?? [])
          years.add(Number(y));
        walk(x, depth + 1);
      }
  };
  for (const r of results) walk(r, 0);
  for (const s of extraText) fromText(s);
  return { values, years, links };
}

function supported(t: NumberToken, allowed: Allowed): boolean {
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol * (1 + 1e-9) + 1e-9;
  const v = Math.abs(t.value);
  switch (t.kind) {
    case "small":
    case "day":
      return true;
    case "year":
      return allowed.years.has(v);
    case "ordinal":
      return v <= 10 || allowed.values.includes(v);
    case "percent":
      return allowed.values.some((a) => near(a, v, t.tolerance) || near(a * 100, v, t.tolerance));
    case "amount":
      return allowed.values.some((a) => near(a, v, t.tolerance));
  }
}

export interface Check {
  ok: boolean;
  /** Numbers in the answer that no tool returned, as written. */
  unsupported: string[];
  /** How many numbers were checked. */
  checked: number;
}

/** Checks every number in an answer against the tool results. */
export function checkNumbers(answer: string, allowed: Allowed): Check {
  const tokens = extractNumbers(answer);
  const unsupported = tokens.filter((t) => !supported(t, allowed)).map((t) => t.raw);
  return {
    ok: unsupported.length === 0,
    unsupported: [...new Set(unsupported)],
    checked: tokens.length,
  };
}

/**
 * Keeps a Markdown link only when its address is a page the tools returned (or one of the site's
 * own pages that every answer may point to); any other link becomes its words.
 */
export function keepKnownLinks(
  answer: string,
  allowed: Allowed,
  always: readonly string[] = [],
): string {
  return answer.replace(/\[([^\]]*)\]\(([^)\s]*)\)/g, (whole, words: string, href: string) =>
    allowed.links.has(href) || always.includes(href) ? whole : words,
  );
}
