// Minimal stand-in until the pages worker supplies real templates.
import type { IndexEntry, PlaceFile } from "../../schema/types.ts";

const escapeHtml = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const layout = (title: string, body: string): string =>
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;

export function renderHome(index: readonly IndexEntry[]): string {
  const items = index
    .map((e) => `<li><a href="/${escapeHtml(e.slug)}/">${escapeHtml(e.name)}</a></li>`)
    .join("\n");
  return layout(
    "Money Ledger",
    `<h1>Money Ledger</h1>\n<p>How governments raise and spend public money.</p>\n<ul>\n${items}\n</ul>`,
  );
}

export function renderPlace(file: PlaceFile): string {
  const { name } = file.place;
  return layout(`${name} | Money Ledger`, `<h1>${escapeHtml(name)}</h1>`);
}
