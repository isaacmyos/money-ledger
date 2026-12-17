// What a refresh runs: which layers, in what order, and each script's own command line. Pure,
// apart from reading which places a layer has built, so the tests and `--plan` show the same plan
// the command carries out.
import { GROUPS, LAYERS, layerById, unattended, type Group, type Layer } from "../layers.ts";
import { expand } from "./snapshot.ts";

export interface Invocation {
  script: string;
  args: readonly string[];
}

export interface Step {
  layer: Layer;
  /** Empty for a layer with nothing to run (manual) or for --check. */
  invocations: readonly Invocation[];
  /** The places this step covers; empty for all. */
  places: readonly string[];
  /** Why the layer was added: "after census". */
  reason?: string;
}

export const GROUP_PREFIX = "group:";

/** Every target the command takes: layer ids, group:<name> and all. */
export function targetNames(): string[] {
  return [...LAYERS.map((l) => l.id), ...Object.keys(GROUPS).map((g) => GROUP_PREFIX + g), "all"];
}

/** The layers a target names. A group means the layers the scheduled workflow may run in it. */
export function layersOf(target: string): Layer[] {
  if (target === "all") return [...LAYERS];
  if (target.startsWith(GROUP_PREFIX)) {
    const group = target.slice(GROUP_PREFIX.length);
    if (!(group in GROUPS))
      throw new Error(`No group "${group}"; the groups are ${Object.keys(GROUPS).join(", ")}`);
    return LAYERS.filter((l) => l.group === (group as Group) && unattended(l));
  }
  const layer = layerById(target);
  if (layer === undefined)
    throw new Error(`No dataset "${target}". \`npm run refresh -- list\` shows them all.`);
  return [layer];
}

/**
 * The layers to run for `targets`, in dependency order: the named ones, then the derived layers
 * that read them (unless `only`), each after the layers it reads.
 */
export function orderLayers(
  targets: readonly Layer[],
  only: boolean,
): { layer: Layer; reason?: string }[] {
  const chosen = new Map<string, string | undefined>(targets.map((l) => [l.id, undefined]));
  if (!only) {
    let grew = true;
    while (grew) {
      grew = false;
      for (const l of LAYERS)
        if (l.group === "derived" && !chosen.has(l.id) && l.run !== undefined) {
          const reads = (l.after ?? []).filter((a) => chosen.has(a));
          if (reads.length > 0) {
            chosen.set(l.id, `reads ${reads.join(", ")}`);
            grew = true;
          }
        }
    }
  }
  const out: { layer: Layer; reason?: string }[] = [];
  const visit = (l: Layer, path: readonly string[]) => {
    if (out.some((o) => o.layer.id === l.id)) return;
    if (path.includes(l.id))
      throw new Error(`Layers read each other: ${[...path, l.id].join(" → ")}`);
    for (const a of l.after ?? []) {
      const before = layerById(a);
      if (before !== undefined && chosen.has(a)) visit(before, [...path, l.id]);
    }
    const reason = chosen.get(l.id);
    out.push(reason === undefined ? { layer: l } : { layer: l, reason });
  };
  for (const l of LAYERS) if (chosen.has(l.id)) visit(l, []);
  return out;
}

/** The place ids a layer has built: the ids in its output file names (or folder names). */
export function builtPlaces(root: string, layer: Layer): string[] {
  const ids = layer.outputs.flatMap((o) =>
    expand(root, [o.glob]).flatMap((p) => {
      const m = /\/(\d{2}|\d{7}|us)(?:\.json$|\/)/.exec(p);
      return m === null ? [] : [m[1]!];
    }),
  );
  return [...new Set(ids)].sort();
}

/** The script command lines for one layer. Throws when the layer can't take the places given. */
export function invocations(
  root: string,
  layer: Layer,
  places: readonly string[],
  offline: boolean,
): Invocation[] {
  const run = layer.run;
  if (run === undefined) return [];
  const extra = offline && run.offline !== false ? ["--offline"] : [];
  if (run.folders !== undefined) {
    const folders = run.folders;
    const ids =
      places.length > 0
        ? places
        : Object.keys(folders).sort((a, b) => folders[a]!.localeCompare(folders[b]!));
    return ids.map((id) => {
      const folder = folders[id];
      if (folder === undefined)
        throw new Error(
          `${layer.id} has no pipeline for ${id}; it has ${Object.keys(folders).length} places (npm run refresh -- list ${layer.id})`,
        );
      return { script: run.script.replace("{folder}", folder), args: extra };
    });
  }
  const place = run.place;
  if (places.length > 0 && place === undefined)
    throw new Error(`${layer.id} covers every place in one run; it takes no --place`);
  const ids = places.length > 0 ? places : place?.always === true ? builtPlaces(root, layer) : [];
  if (place === undefined || ids.length === 0) return [{ script: run.script, args: extra }];
  if (place.many) return [{ script: run.script, args: [...ids.flatMap(place.args), ...extra] }];
  return ids.map((id) => ({ script: run.script, args: [...place.args(id), ...extra] }));
}

/** A command line as a person would type it. */
export function commandLine(i: Invocation): string {
  return ["npx tsx", i.script, ...i.args].join(" ");
}

/**
 * What the scheduled workflow runs for a cron string (or a group picked by hand): one target per
 * matrix job. A group's second pass with `only` runs just those layers.
 */
export function scheduledTargets(
  schedule: string | undefined,
  group: string | undefined,
): string[] {
  if (group !== undefined && group !== "") {
    if (group === "all")
      return Object.entries(GROUPS)
        .filter(([, g]) => g.schedule.length > 0)
        .map(([name]) => GROUP_PREFIX + name);
    if (!(group in GROUPS) || GROUPS[group as Group].schedule.length === 0)
      throw new Error(`No scheduled group "${group}"`);
    return [GROUP_PREFIX + group];
  }
  for (const [name, g] of Object.entries(GROUPS))
    for (const s of g.schedule)
      if (s.cron === schedule) return s.only === undefined ? [GROUP_PREFIX + name] : [...s.only];
  throw new Error(`No group runs on "${schedule ?? ""}"`);
}
