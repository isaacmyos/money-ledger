// Every state a block of content can be in besides "here is the number":
// not reported, doesn't apply, nothing found, something broke, and still loading.
// None of them ever shows a number in place of the missing one.
import { cx, esc, heading, type HeadingLevel } from "../html.ts";
import { icon, type IconName } from "../icons.ts";

export interface Link {
  href: string;
  label: string;
}

function links(items: readonly (Link | undefined)[]): string {
  const present = items.filter((l): l is Link => l !== undefined);
  if (present.length === 0) return "";
  return `<p class="notice-links">${present.map((l) => `<a href="${esc(l.href)}">${esc(l.label)}</a>`).join("")}</p>`;
}

function notice(
  kind: string,
  mark: IconName,
  title: string,
  body: string,
  extra: string,
  level: HeadingLevel,
  role = "",
): string {
  return `<div class="${cx("notice", `notice--${kind}`)}"${role}>
${icon(mark, "icon notice-icon")}
<div class="notice-text">
${heading(level, title, "notice-title")}
<p class="notice-body">${esc(body)}</p>
${extra}
</div>
</div>`;
}

export interface MissingDataProps {
  /** Plain sentence naming what's missing: "Example City didn't report police spending for fiscal 2024." */
  body: string;
  /** The government's own publication, when one exists. */
  source?: Link | undefined;
  /** Our explanation of how missing data is handled. */
  learnMore: Link;
  title?: string;
  level?: HeadingLevel;
}

export function missingData(p: MissingDataProps): string {
  return notice(
    "missing",
    "gap",
    p.title ?? "Not reported by this government",
    p.body,
    links([p.source, p.learnMore]),
    p.level ?? 3,
  );
}

export interface NotApplicableProps {
  /** "This city doesn't run its own schools" */
  title: string;
  /** Who does: "Schools here are run by Example City Public Schools, a separate government." */
  body: string;
  link?: Link | undefined;
  level?: HeadingLevel;
}

export function notApplicable(p: NotApplicableProps): string {
  return notice("na", "notApplicable", p.title, p.body, links([p.link]), p.level ?? 3);
}

/** A service the government runs itself, so its spending is in the figures (a city's schools). */
export function included(p: NotApplicableProps): string {
  return notice("included", "info", p.title, p.body, links([p.link]), p.level ?? 3);
}

export interface EmptyStateProps {
  title: string;
  body: string;
  action?: Link | undefined;
  level?: HeadingLevel;
}

export function emptyState(p: EmptyStateProps): string {
  return notice("empty", "search", p.title, p.body, links([p.action]), p.level ?? 3);
}

export interface ErrorStateProps {
  title: string;
  /** What happened and what to do, without blame or jargon. */
  body: string;
  action?: Link | undefined;
  level?: HeadingLevel;
  /** True when inserted after load, so screen readers announce it. */
  live?: boolean;
}

export function errorState(p: ErrorStateProps): string {
  return notice(
    "error",
    "alert",
    p.title,
    p.body,
    links([p.action]),
    p.level ?? 3,
    p.live === true ? ' role="alert"' : "",
  );
}

export type LoadingShape = "card" | "chart" | "list";

/**
 * A placeholder the exact size of what it stands for, so nothing moves when content arrives.
 * The shimmer stops for readers who prefer reduced motion.
 */
export function loading(label: string, shape: LoadingShape = "card"): string {
  const lines: Record<LoadingShape, string> = {
    card: '<span class="sk sk-line sk-short"></span><span class="sk sk-figure"></span><span class="sk sk-line"></span>',
    chart: '<span class="sk sk-line sk-short"></span><span class="sk sk-chart"></span>',
    list: '<span class="sk sk-row"></span><span class="sk sk-row"></span><span class="sk sk-row"></span><span class="sk sk-row"></span>',
  };
  return `<div class="${cx("skeleton", `skeleton--${shape}`)}" role="status"><span class="sr">${esc(label)}</span>${lines[shape]}</div>`;
}
