// A place's tab bar (docs/redesign-2026-12.md §3.1): links to pages, not a tablist, so every tab
// works without JavaScript and can be linked to. The current tab carries aria-current; with
// JavaScript it is scrolled into view and the edges fade while there is more to scroll.
import { esc } from "../html.ts";

export interface TabLink {
  label: string;
  href: string;
  current: boolean;
}

export function tabBar(label: string, tabs: readonly TabLink[]): string {
  const items = tabs
    .map(
      (t) =>
        `<li><a href="${esc(t.href)}"${t.current ? ' aria-current="page"' : ""}>${esc(t.label)}</a></li>`,
    )
    .join("");
  return `<nav class="tabs" aria-label="${esc(label)}"><div class="wrap"><ul class="tabs-list">${items}</ul></div></nav>`;
}
