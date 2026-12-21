// Helpers for the page scripts the build bundles (pages/*-client.ts): an element by its id, and a
// JSON file the build wrote for the page.

/** The element with this id, if it is the kind asked for: `byId("q", HTMLInputElement)`. */
export function byId<T extends HTMLElement>(id: string, kind: abstract new () => T): T | null {
  const element = document.getElementById(id);
  return element instanceof kind ? element : null;
}

/**
 * A JSON file this build wrote for the page, as the type the build wrote it with. A page script
 * casts rather than parses with a schema: zod would not fit a page's 50 KB of JavaScript.
 */
export async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}

/** Runs `search` 120 ms after typing stops in `input`, and at once when its form is submitted. */
export function onSearch(input: HTMLInputElement, search: () => void): void {
  let timer = 0;
  input.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(search, 120);
  });
  input.form?.addEventListener("submit", (e) => {
    e.preventDefault();
    search();
  });
}
