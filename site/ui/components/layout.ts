// Page-level building blocks: titled sections, the scope switch, link lists, the search field and
// prose. Pages compose these with the figure components; they never write their own markup for
// structure, so every page shares one rhythm.
import { cx, esc, heading, type HeadingLevel } from "../html.ts";
import { icon } from "../icons.ts";

export interface SectionProps {
  /** Anchor for links to this section; unique on the page. */
  id: string;
  title: string;
  /** One plain sentence under the title. */
  intro?: string | undefined;
  /** Trusted HTML. */
  body: string;
  level?: HeadingLevel;
}

export function section(p: SectionProps): string {
  const titleId = `${p.id}-title`;
  const intro = p.intro === undefined ? "" : `<p class="section-intro">${esc(p.intro)}</p>`;
  return `<section class="section" id="${esc(p.id)}" aria-labelledby="${esc(titleId)}">
<header class="section-head">${heading(p.level ?? 2, p.title, "section-title", titleId)}${intro}</header>
${p.body}
</section>`;
}

/** Two columns on wide screens, one on phones. Trusted HTML for each column. */
export function columns(...items: string[]): string {
  return `<div class="columns">${items.map((i) => `<div class="column">${i}</div>`).join("")}</div>`;
}

export interface SwitchOption {
  label: string;
  href: string;
  current: boolean;
}

export interface ScopeSwitchProps {
  /** Names the choice for screen readers: "Which governments". */
  label: string;
  options: readonly SwitchOption[];
  /** One line explaining the current option. Trusted HTML (may hold a glossary term). */
  note: string;
}

/**
 * A choice between views of the same data that live at their own addresses, so it works without
 * JavaScript and every view can be linked to. Looks like a segmented control.
 */
export function scopeSwitch(p: ScopeSwitchProps): string {
  const links = p.options
    .map(
      (o) =>
        `<a href="${esc(o.href)}"${o.current ? ' aria-current="page"' : ""}>${esc(o.label)}</a>`,
    )
    .join("");
  return `<div class="switch"><nav class="seg seg--links" aria-label="${esc(p.label)}">${links}</nav><p class="switch-note">${p.note}</p></div>`;
}

export interface LinkItem {
  label: string;
  href: string;
  /** Quiet text after the label, such as a figure or a short note. */
  meta?: string | undefined;
}

export interface LinkListProps {
  items: readonly LinkItem[];
  /** Lets a search field filter this list (see searchField). */
  id?: string | undefined;
  /** Several columns on wide screens, for long alphabetical lists. */
  dense?: boolean;
  /** Labels short enough (state names) for two columns even on a phone; implies dense. */
  short?: boolean;
  label?: string | undefined;
}

export function linkList(p: LinkListProps): string {
  const items = p.items
    .map(
      (i) =>
        `<li><a class="link-row" href="${esc(i.href)}"><span class="link-label">${esc(i.label)}</span>${i.meta === undefined ? "" : `<span class="link-meta">${esc(i.meta)}</span>`}${icon("chevron", "icon link-chevron")}</a></li>`,
    )
    .join("");
  const id = p.id === undefined ? "" : ` id="${esc(p.id)}"`;
  const label = p.label === undefined ? "" : ` aria-label="${esc(p.label)}"`;
  const dense = p.dense === true || p.short === true;
  return `<ul class="${cx("links", dense && "links--dense", p.short === true && "links--short")}"${id}${label}>${items}</ul>`;
}

export interface SearchFieldProps {
  id: string;
  label: string;
  placeholder: string;
  /** Where the form goes without JavaScript. */
  action: string;
  /** Suggestions the browser offers as the reader types, without JavaScript. */
  suggestions?: readonly string[] | undefined;
  /** Id of a linkList this field filters as the reader types (with JavaScript). */
  filters?: string | undefined;
  value?: string | undefined;
  /** Trusted HTML inside the form after the field: filters that go with it (the payee table's). */
  extra?: string | undefined;
  /** Extra class on the form. */
  className?: string | undefined;
}

export function searchField(p: SearchFieldProps): string {
  const listId = `${p.id}-suggestions`;
  const datalist =
    p.suggestions === undefined
      ? ""
      : `<datalist id="${esc(listId)}">${p.suggestions.map((s) => `<option value="${esc(s)}"></option>`).join("")}</datalist>`;
  const list = p.suggestions === undefined ? "" : ` list="${esc(listId)}"`;
  const filters = p.filters === undefined ? "" : ` data-filter="${esc(p.filters)}"`;
  const value = p.value === undefined ? "" : ` value="${esc(p.value)}"`;
  return `<form class="${p.className === undefined ? "find" : `find ${esc(p.className)}`}" role="search" action="${esc(p.action)}" method="get">
<label class="find-label" for="${esc(p.id)}">${esc(p.label)}</label>
<div class="find-row">${icon("search", "icon find-icon")}<input class="find-input" id="${esc(p.id)}" name="q" type="search" placeholder="${esc(p.placeholder)}" autocomplete="off" enterkeyhint="search"${list}${filters}${value}><button class="find-go" type="submit">Go</button></div>
${datalist}${p.extra ?? ""}
</form>`;
}

/** Long-form text (methods, corrections). Trusted HTML of paragraphs, lists and h2/h3. */
export function prose(html: string): string {
  return `<div class="prose">${html}</div>`;
}

export interface PageIntroProps {
  /** Small line above the title. */
  context?: string | undefined;
  title: string;
  lede?: string | undefined;
}

/** The top of a page that isn't answering a money question (methods, places, compare). */
export function pageIntro(p: PageIntroProps): string {
  const context = p.context === undefined ? "" : `<p class="answer-context">${esc(p.context)}</p>`;
  const lede = p.lede === undefined ? "" : `<p class="intro-lede">${esc(p.lede)}</p>`;
  return `<header class="intro">${context}${heading(1, p.title, "intro-title")}${lede}</header>`;
}
