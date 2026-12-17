// Helpers for the page scripts the build bundles (pages/*-client.ts): an element by its id, and a
// JSON file the build wrote for the page.

/** The element with this id, if it is the kind asked for: `byId("q", HTMLInputElement)`. */
export function byId<T extends HTMLElement>(id: string, kind: abstract new () => T): T | null {
  const element = document.getElementById(id);
  return element instanceof kind ? element : null;
}

export async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}
