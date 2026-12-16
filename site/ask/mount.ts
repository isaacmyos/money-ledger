// Ask AI in the page shell: the header's Ask button, the chat drawer, and the stylesheet and
// script they need (ask.css, ask.js), on every page the frame draws (components/frame.ts). The
// drawer is the design system's `drawer` (a <dialog>, so focus stays inside and Escape closes it,
// with the :target fallback); the button is a drawer link that ui.js opens. The script is
// deferred and small; the questions it suggests depend on the kind of page, and the server reads
// the page's address for the rest (handler.ts, pageContext).
//
// The off switch: the build reads ANTHROPIC_API_KEY. Without it (local builds, tests, a deploy
// whose owner hasn't set it), no page shows the button, so none offers something that can't work.
// ASK_ENABLED=0 turns it off with a key set.
import { drawer } from "../ui/components/drawer.ts";
import { esc } from "../ui/html.ts";

export const ASK_CSS_PATH = "/ask.css";
export const ASK_JS_PATH = "/ask.js";
// Not "ask": How we count has a section with that anchor (/methods/#ask), and two elements with
// one id would break the drawer there (getElementById finds the heading) and its :target fallback.
export const ASK_DRAWER_ID = "ask-ai";

type Env = Record<string, string | undefined>;

/** Whether this build shows Ask AI: an API key is set and it isn't turned off. */
export function askEnabled(env: Env = process.env): boolean {
  return (env["ANTHROPIC_API_KEY"] ?? "").trim() !== "" && env["ASK_ENABLED"] !== "0";
}

/**
 * The kind of page, for the questions the drawer suggests: the home page, a place's pages (with
 * its tab bar; its Workforce tab and pages, and its Payees tab and pages where it has a checkbook,
 * have their own), the compare pages, the transparency pages, the About family (About, How we
 * count, Glossary, Corrections), and any other page with no place of its own.
 */
export type AskWhere =
  "home" | "place" | "workforce" | "payees" | "compare" | "transparency" | "about" | "national";

export interface AskParts {
  /** Trusted HTML for <head>: the stylesheet and the deferred script. */
  head: string;
  /** Trusted HTML for the header's tools: the Ask button. */
  button: string;
  /** Trusted HTML for the end of <body>: the drawer. */
  drawer: string;
}

const NONE: AskParts = { head: "", button: "", drawer: "" };

// Four rays, the Minnesota site's Ask mark.
const SPARK = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/></svg>`;

/**
 * Questions to start with. On a place page "here" is that place (the server knows the page);
 * elsewhere a question that names no place is about the whole country.
 */
export const SUGGESTIONS: Record<AskWhere, readonly string[]> = {
  home: [
    "Which states spent the most per resident?",
    "How big was the federal deficit last year?",
    "Why doesn't Texas have a checkbook on this site?",
  ],
  place: [
    "How has spending here changed, after inflation?",
    "What does this government spend the most on?",
    "How much federal money came here?",
  ],
  // Questions get_workforce answers from a payroll file or, without one, from Census's survey.
  workforce: [
    "How many people work for this government, and how has that changed?",
    "Where do most of its employees work?",
    "How does its workforce compare with similar places?",
  ],
  payees: [
    "Who were the largest payees here?",
    "Which agency or department paid the most?",
    "How much went to the 10 largest payees?",
  ],
  compare: [
    "Which states spent the most per resident on K–12 schools?",
    "How does Iowa's spending per resident compare with Minnesota's?",
    "Which cities spent the most per resident on police?",
  ],
  transparency: [
    "Why doesn't Texas have a checkbook on this site?",
    "Does this site have Ohio's budget books?",
    "How do you decide a government's payments are missing?",
  ],
  about: [
    "How do you count Medicaid spending?",
    "What does “not counted in this measure” mean?",
    "Why are some city figures Census estimates?",
  ],
  national: [
    "Which states spent the most per resident?",
    "How big was the federal deficit last year?",
    "How do you count spending per resident?",
  ],
};

/** The question box's hint, by the kind of page. */
const PLACEHOLDER: Record<AskWhere, string> = {
  home: "Ask about spending, budgets, payees…",
  place: "Ask about spending, budgets, payees…",
  workforce: "Ask about employees, agencies, pay…",
  payees: "Ask about payees, agencies, payments…",
  compare: "Ask about how places compare…",
  transparency: "Ask about what governments publish…",
  about: "Ask about how the site counts…",
  national: "Ask about spending, budgets, payees…",
};

function body(where: AskWhere): string {
  const sugg = SUGGESTIONS[where]
    .map(
      (q) =>
        `<li><button type="button" class="ask-chip" data-ask-q="${esc(q)}">${esc(q)}</button></li>`,
    )
    .join("");
  return `<div class="ask" data-ask>
<div class="ask-log" role="log" aria-live="polite" aria-label="Questions and answers" tabindex="-1"></div>
<div class="ask-hello">
<p>Ask about the figures on this site. Code looks up and computes every number, and checks the answer before it's shown.</p>
<p class="ask-try" id="ask-try">Try asking</p>
<ul class="ask-sugg" aria-labelledby="ask-try">${sugg}</ul>
</div>
<p class="ask-nojs">Ask AI needs JavaScript. Every figure it uses is on the site's pages: start from <a href="/places/">Places</a>.</p>
<form class="ask-form js-only" novalidate>
<label class="sr" for="ask-q">Your question</label>
<textarea id="ask-q" name="q" rows="2" maxlength="300" placeholder="${esc(PLACEHOLDER[where])}"></textarea>
<button class="ask-send" type="submit">Ask</button>
</form>
<p class="ask-fine">Nonpartisan, and only from this site's data. Check the linked pages for anything important.</p>
</div>`;
}

/** The Ask button, drawer and assets for a page, or nothing when this build has no key. */
export function askParts(where: AskWhere | null, env: Env = process.env): AskParts {
  if (where === null || !askEnabled(env)) return NONE;
  return {
    head: `\n<link rel="stylesheet" href="${ASK_CSS_PATH}">\n<script src="${ASK_JS_PATH}" defer></script>`,
    button: `<a class="ibtn ask-open js-only" href="#${ASK_DRAWER_ID}" data-drawer="${ASK_DRAWER_ID}" aria-haspopup="dialog">${SPARK}<span class="ask-word">Ask</span><span class="sr"> AI about this data</span></a>\n`,
    drawer: `\n${drawer({
      id: ASK_DRAWER_ID,
      title: "Ask AI",
      description: "Answers come only from this site's data.",
      body: body(where),
    })}`,
  };
}
