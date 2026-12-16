// The Local tab's table names, packed small for its JSON and unpacked by its script
// (local.ts, local-client.ts). No imports: the browser bundle stays small.

/**
 * Names, shortened: the 36 commonest long words ("District", "Township", "Independent") become
 * "~" and a base-36 digit, which local-client.ts spells out again. Names with a "~" of their own
 * are never shortened; none in Census's directories has one.
 */
export function packNames(names: readonly string[]): { names: string; words: string[] } {
  if (names.some((n) => n.includes("~"))) return { names: names.join("\n"), words: [] };
  const counts = new Map<string, number>();
  for (const n of names)
    for (const w of n.split(" ")) if (w.length >= 4) counts.set(w, (counts.get(w) ?? 0) + 1);
  const words = [...counts]
    .filter(([w, k]) => k * (w.length - 2) > 40)
    .sort((a, b) => b[1] * (b[0].length - 2) - a[1] * (a[0].length - 2) || (a[0] < b[0] ? -1 : 1))
    .slice(0, 36)
    .map(([w]) => w);
  const code = new Map(words.map((w, i) => [w, `~${i.toString(36)}`]));
  return {
    names: names
      .map((n) =>
        n
          .split(" ")
          .map((w) => code.get(w) ?? w)
          .join(" "),
      )
      .join("\n"),
    words,
  };
}

/** packNames, undone. */
export function unpackNames(names: string, words: readonly string[]): string[] {
  return names
    .split("\n")
    .map((n) => n.replace(/~([0-9a-z])/g, (m, d: string) => words[parseInt(d, 36)] ?? m));
}
