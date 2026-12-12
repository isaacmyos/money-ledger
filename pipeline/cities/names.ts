// Census directories print names in capitals ("BOSTON CITY SCH"); records show them readably.
export function titleCase(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b([a-z])/g, (ch) => ch.toUpperCase())
    .replace(/(?<!^)\b(Of|And|For)\b/g, (w) => w.toLowerCase())
    .replace(/\bSchs?\b/g, "Schools")
    .replace(/\bInst\b/g, "Institute");
}

/** "A", "A and B", "A, B and C". */
export function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
