// The registry (pipeline/layers.ts) must describe the repository as it is: every data file,
// receipt and entry point belongs to exactly one dataset, and everything it names exists.
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
import { join, matchesGlob } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GROUPS, LAYERS, SHARED_OUTPUTS, unattended, type Layer } from "../../pipeline/layers.ts";
import { folderOf, loadPlaces, placeFolder } from "../../pipeline/lib/places.ts";
import { orderLayers } from "../../pipeline/refresh/plan.ts";
import { expand } from "../../pipeline/refresh/snapshot.ts";
import { layerStatus } from "../../pipeline/refresh/status.ts";
import { capture } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const files = (pattern: string) => globSync(pattern, { cwd: ROOT }).sort();
/** A layer's entry points: its script, or one per place for a layer with a script per place. */
const entryPoints = (l: Layer): string[] =>
  l.run === undefined
    ? []
    : l.run.place === "folder"
      ? (l.places?.() ?? []).map((id) => l.run!.script.replace("{folder}", folderOf(ROOT, id)))
      : [l.run.script];
const owners = (path: string, globsOf: (l: Layer) => readonly string[]) =>
  LAYERS.filter((l) => globsOf(l).some((g) => matchesGlob(path, g))).map((l) => l.id);

/** The datasets of code review 3, section 1.4 (transparency's FAC step split in two). */
const DATASETS = [
  "census",
  "cities",
  "federal",
  "prices",
  "flows",
  "geo",
  "findings",
  "transparency-fac",
  "transparency-scores",
  "transparency-evidence",
  "subrecipients",
  "auditor-reports",
  "workforce",
  "pensions",
  "local",
  "budgets",
  "budget-execution",
  "checkbooks",
  "payroll",
  "grants",
  "contracts",
  "capital",
  "tax-breaks",
  "agencies",
  "anomalies",
  "fiscal",
  "inventory",
];

describe("the registry", () => {
  it("lists every dataset once", () => {
    const ids = LAYERS.map((l) => l.id);
    expect([...ids].sort()).toEqual([...DATASETS].sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts every data file in exactly one dataset's outputs (or the shared files)", () => {
    const problems = tracked("data")
      .filter((p) => !/^data\/(sources|raw-manifests)\//.test(p))
      .flatMap((p) => {
        const who = owners(p, (l) => l.outputs.map((o) => o.glob));
        if (SHARED_OUTPUTS.some((o) => matchesGlob(p, o.glob)) && who.length <= 1) return [];
        return who.length === 1
          ? []
          : [`${p}: ${who.length === 0 ? "no dataset" : who.join(", ")}`];
      });
    expect(problems).toEqual([]);
  });

  it("puts every receipt and raw-file manifest in exactly one dataset", () => {
    const problems = [
      ...tracked("data/sources").map(
        (p) => [p, owners(p, (l) => l.receipts?.sources ?? [])] as const,
      ),
      ...tracked("data/raw-manifests").map(
        (p) => [p, owners(p, (l) => l.receipts?.manifests ?? [])] as const,
      ),
    ].flatMap(([p, who]) => (who.length === 1 ? [] : [`${p}: ${who.join(", ") || "no dataset"}`]));
    expect(problems).toEqual([]);
  });

  it("makes every pipeline entry point some dataset's", () => {
    const scripts = new Set(LAYERS.flatMap(entryPoints));
    const entries = files("pipeline/{*,*/*}/run*.ts").filter(
      (p) => !p.startsWith("pipeline/refresh/"),
    );
    expect(entries.filter((p) => !scripts.has(p))).toEqual([]);
  });

  it("names scripts that exist", () => {
    const named = LAYERS.flatMap((l) => [
      ...entryPoints(l),
      ...(l.checks ?? []).map((c) => c.script),
      ...(l.tools ?? []).map((t) => t.script),
    ]);
    expect(named.filter((p) => !existsSync(join(ROOT, p)))).toEqual([]);
  });

  it.each(["checkbooks", "payroll"])(
    "has a %s folder for every place it lists, whose config names that place",
    (layer) => {
      const onDisk = readdirSync(join(ROOT, "pipeline", layer), { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== "lib")
        .map((d) => d.name)
        .sort();
      const ids = LAYERS.find((l) => l.id === layer)?.places?.() ?? [];
      expect(ids.map((id) => folderOf(ROOT, id)).sort()).toEqual(onDisk);
      for (const id of ids) {
        const folder = folderOf(ROOT, id);
        const config = readFileSync(join(ROOT, "pipeline", layer, folder, "config.ts"), "utf8");
        expect(config, `${folder}/config.ts`).toMatch(new RegExp(`(placeId|fips): "${id}"`));
      }
    },
  );

  // Code review 3, N1: a per-place folder is its place's slug with "/" as "-" ("mn",
  // "ca-san-francisco"), so no folder name can mean two places ("la" is Louisiana).
  it.each(["budgets", "capital", "checkbooks", "contracts", "payroll", "tax-breaks"])(
    "names every pipeline/%s folder by its place's slug",
    (layer) => {
      const places = loadPlaces(ROOT);
      const byFolder = new Map(places.map((p) => [placeFolder(p), p.id]));
      const onDisk = readdirSync(join(ROOT, "pipeline", layer), { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== "lib")
        .map((d) => d.name);
      expect(onDisk.filter((f) => !byFolder.has(f))).toEqual([]);
      const listed = LAYERS.find((l) => l.id === layer)?.places?.() ?? [];
      const folderOf = (id: string) => placeFolder(places.find((p) => p.id === id) ?? { slug: id });
      expect(listed.filter((id) => !onDisk.includes(folderOf(id)))).toEqual([]);
    },
  );

  it("names settings that exist", () => {
    const problems = LAYERS.flatMap((l) =>
      (l.knobs ?? []).flatMap((k) => {
        const found = expand(ROOT, [k.file.replace("{folder}", "*").replace("{id}", "*")]);
        if (found.length === 0) return [`${l.id}: no file ${k.file}`];
        const identifier = /^[A-Za-z_]\w*$/.test(k.name);
        if (identifier && !found.some((f) => readFileSync(join(ROOT, f), "utf8").includes(k.name)))
          return [`${l.id}: ${k.name} is not in ${k.file}`];
        return [];
      }),
    );
    expect(problems).toEqual([]);
  });

  it("links method docs that exist, with their headings", () => {
    const slug = (heading: string) =>
      heading
        .toLowerCase()
        .replace(/[^\w\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-");
    const problems = LAYERS.flatMap((l) => {
      const [file, anchor] = l.method.split("#") as [string, string | undefined];
      if (!existsSync(join(ROOT, file))) return [`${l.id}: no ${file}`];
      if (anchor === undefined) return [];
      const headings = readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .filter((line) => line.startsWith("#"))
        .map((line) => slug(line.replace(/^#+\s*/, "")));
      return headings.includes(anchor) ? [] : [`${l.id}: no heading #${anchor} in ${file}`];
    });
    expect(problems).toEqual([]);
  });

  it("names tests that exist", () => {
    const empty = LAYERS.filter((l) => l.tests.length > 0 && expand(ROOT, l.tests).length === 0);
    expect(empty.map((l) => l.id)).toEqual([]);
    // geo has no tests of its own yet; any other dataset without tests is a mistake.
    expect(LAYERS.filter((l) => l.tests.length === 0).map((l) => l.id)).toEqual(["geo"]);
  });

  it("gives every gaps dataset in data/gaps.json one owner", () => {
    const gaps = z
      .object({ gaps: z.array(z.object({ dataset: z.string() })) })
      .parse(JSON.parse(readFileSync(join(ROOT, "data", "gaps.json"), "utf8")));
    const problems = [...new Set(gaps.gaps.map((g) => g.dataset))].flatMap((dataset) => {
      const who = LAYERS.filter((l) => l.gaps?.includes(dataset));
      return who.length === 1
        ? []
        : [`${dataset}: ${who.map((l) => l.id).join(", ") || "no dataset"}`];
    });
    expect(problems).toEqual([]);
  });

  it("says who runs each dataset, and why a person must", () => {
    for (const l of LAYERS) {
      expect(l.runner === "ci" || l.why !== undefined, `${l.id} needs a why`).toBe(true);
      expect(l.group === "manual", `${l.id}: manual is a person's`).toBe(l.runner === "person");
      expect(l.runner === "person", `${l.id}: a person's dataset runs nothing`).toBe(
        l.run === undefined,
      );
      for (const a of l.after ?? [])
        expect(
          LAYERS.some((x) => x.id === a),
          `${l.id} after ${a}`,
        ).toBe(true);
    }
    expect(() => orderLayers(LAYERS, true)).not.toThrow();
  });

  it("schedules every dataset that can run unattended", () => {
    const scheduled = new Set(
      orderLayers(
        LAYERS.filter((l) => unattended(l) && GROUPS[l.group].schedule.length > 0),
        false,
      ).map((o) => o.layer.id),
    );
    expect(LAYERS.filter((l) => unattended(l) && !scheduled.has(l.id)).map((l) => l.id)).toEqual(
      [],
    );
  });

  it("marks as discontinued only places the dataset has, at the year their data ends", () => {
    const ids = new Set(loadPlaces(ROOT).map((p) => p.id));
    for (const l of LAYERS) {
      const entries = Object.entries(l.discontinued ?? {});
      if (entries.length === 0) continue;
      expect(l.due, `${l.id}: discontinued needs a due rule`).toBeDefined();
      for (const [id, d] of entries) {
        expect(ids.has(id), `${l.id} ${id}: a place`).toBe(true);
        expect(l.places?.() ?? [], `${l.id} ${id}: one of its places`).toContain(id);
        expect(d.checked, `${l.id} ${id}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(d.says.trim(), `${l.id} ${id}`).not.toBe("");
      }
      // Read on the day each was checked: the data must still end at the entry's year, so the
      // entry holds. A newer year in the data means the entry is out of date: remove it.
      const byDate = new Map<string, ReturnType<typeof layerStatus>>();
      for (const [id, d] of entries) {
        const status = byDate.get(d.checked) ?? layerStatus(ROOT, l, d.checked);
        byDate.set(d.checked, status);
        const place = status.places.find((p) => p.placeId === id);
        expect(place?.state, `${l.id} ${id}: data through ${place?.through}`).toBe(d.kind);
      }
    }
  }, 120_000);

  it("refers only to npm scripts that exist", () => {
    const scripts = Object.keys(
      z
        .object({ scripts: z.record(z.string(), z.string()) })
        .parse(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))).scripts,
    );
    const texts = ["docs/REFRESH.md", ".github/workflows/refresh.yml", "docs/operations.md"].map(
      (f) => readFileSync(join(ROOT, f), "utf8"),
    );
    const used = [
      ...new Set(
        texts.flatMap((t) => [...t.matchAll(/npm run ([\w:-]+)/g)].map((m) => capture(m, 1))),
      ),
    ];
    expect(used.filter((s) => !scripts.includes(s) && s !== "$script")).toEqual([]);
  });
});

/**
 * Files git tracks under a folder (data/raw/ is never tracked). Outside a git checkout (an exported
 * snapshot or a release tarball, which hold only tracked files) the files on disk are the same
 * set, less the raw cache.
 */
function tracked(folder: string): string[] {
  if (existsSync(join(ROOT, ".git"))) {
    const out = execFileSync("git", ["ls-files", "-z", "--", folder], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 1 << 26,
    });
    return out.split("\0").filter((p) => p !== "");
  }
  return globSync(`${folder}/**/*`, { cwd: ROOT, withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => join(d.parentPath, d.name).slice(ROOT.length + 1))
    .filter((p) => !p.startsWith("data/raw/"))
    .sort();
}
