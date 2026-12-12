// Pages keep each popover once, at the end of the page (site/ui/popover.ts, liftPopovers). A test
// that reads one part of a page reads that part with the popovers its buttons open.
export function withPopovers(fragment: string, page: string): string {
  const ids = new Set([...fragment.matchAll(/popovertarget="([^"]+)"/g)].map((m) => m[1] ?? ""));
  let out = fragment;
  for (const id of ids) {
    const start = page.indexOf(`id="${id}" popover`);
    if (start < 0) continue;
    const from = page.lastIndexOf("<span", start);
    const end = page.indexOf(
      "</button></span>",
      page.indexOf(`popovertarget="${id}" popovertargetaction="hide"`, from),
    );
    if (end > from) out += page.slice(from, end + "</button></span>".length);
  }
  return out;
}
