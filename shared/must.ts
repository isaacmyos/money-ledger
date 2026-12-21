// Values the code is sure of but the compiler can't be: a regex group that always takes part, the
// last item of a list that is never empty, a map entry made a few lines up. Each helper returns
// the value with its type narrowed and, if the code turns out to be wrong, throws an error that
// says what was missing, where `x!` would let undefined through to fail somewhere later.

/** `value`, or an error naming `what` when it is null or undefined. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined)
    throw new Error(`Expected ${what}, found ${value === null ? "null" : "undefined"}`);
  return value;
}

/** Item `index` of `items`, counting from the end when negative, like `Array.prototype.at`. */
export function itemAt<T>(items: readonly T[], index: number): T {
  const item = items.at(index);
  if (item === undefined)
    throw new RangeError(`No item ${index} in a list of ${items.length} (or it is undefined)`);
  return item;
}

/** The first item of a list that must not be empty. */
export const firstOf = <T>(items: readonly T[]): T => itemAt(items, 0);

/** The last item of a list that must not be empty. */
export const lastOf = <T>(items: readonly T[]): T => itemAt(items, -1);

/** Capture group `n` (a number or a name) of a match; an error when the group didn't take part. */
export function capture(match: RegExpMatchArray, n: number | string): string {
  const value = typeof n === "number" ? match[n] : match.groups?.[n];
  if (value === undefined) throw new Error(`Group ${n} is missing from the match "${match[0]}"`);
  return value;
}

/**
 * Group `n` (a number or a name) of the first match of `re` in `text`; an error when `re` doesn't
 * match or the group didn't take part.
 */
export function matchGroup(re: RegExp, text: string, n: number | string): string {
  const match = re.exec(text);
  if (match === null) throw new Error(`No match for ${String(re)} in "${text.slice(0, 80)}"`);
  return capture(match, n);
}

/** Adds `n` to item `index` of a list of numbers (a row of sums); an error when there is none. */
export function addAt(values: number[], index: number, n: number): void {
  const value = values[index];
  if (value === undefined)
    throw new RangeError(`No item ${index} in a list of ${values.length} numbers`);
  values[index] = value + n;
}

/** The first `n` items of a list that must have at least that many, as a tuple to destructure. */
export function firstItems<T>(items: readonly T[], n: 2): [T, T];
export function firstItems<T>(items: readonly T[], n: 3): [T, T, T];
export function firstItems<T>(items: readonly T[], n: 4): [T, T, T, T];
export function firstItems<T>(items: readonly T[], n: 5): [T, T, T, T, T];
export function firstItems<T>(items: readonly T[], n: 6): [T, T, T, T, T, T];
export function firstItems<T>(items: readonly T[], n: number): T[] {
  return Array.from({ length: n }, (_, i) => itemAt(items, i));
}

/** The entry for `key` in a map that never stores undefined, or an error naming the key. */
export function entryOf<K, V>(map: ReadonlyMap<K, V>, key: K): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`No entry for ${String(key)}`);
  return value;
}

/** The value for `key` in a record that is sure to hold it, or an error naming the key. */
export function recordEntry<K extends PropertyKey, V>(
  record: Readonly<Partial<Record<K, V>>>,
  key: K,
): V {
  const value = record[key];
  if (value === undefined) throw new Error(`No entry for ${String(key)}`);
  return value;
}

/** The entry for `key` in a map that never stores undefined, made and stored first if missing. */
export function getOrInsert<K, V>(map: Map<K, V>, key: K, make: () => NoInfer<V>): V {
  const found = map.get(key);
  if (found !== undefined) return found;
  const value = make();
  map.set(key, value);
  return value;
}

/** `value` if it is one of `allowed`, with its type narrowed to them; an error naming `what` if not. */
export function oneOf<const T extends string>(
  value: string,
  allowed: readonly T[],
  what: string,
): T {
  const found = allowed.find((a) => a === value);
  if (found === undefined)
    throw new Error(`Expected ${what} to be one of ${allowed.join(", ")}, found "${value}"`);
  return found;
}

/** Whether `value` is one of `allowed`, narrowing its type to them. */
export const isOneOf = <const T>(allowed: readonly T[], value: unknown): value is T =>
  allowed.some((a) => a === value);

/** A JSON scalar (text, a number or a boolean) as text; an error naming `what` for anything else. */
export function scalarText(value: unknown, what: string): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const found = value === null ? "null" : Array.isArray(value) ? "a list" : typeof value;
  throw new Error(`Expected ${what} to be text or a number, found ${found}`);
}
