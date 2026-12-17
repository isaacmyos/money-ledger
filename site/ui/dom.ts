// Helpers for the page scripts the build bundles (pages/*-client.ts): an element by its id, and a
// JSON file the build wrote for the page.

export const byId = <T extends HTMLElement>(id: string): T | null =>
  document.getElementById(id) as T | null;

export async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return (await r.json()) as T;
}
