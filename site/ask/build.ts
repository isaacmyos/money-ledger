// Ask AI's part of the build: the drawer's stylesheet and script for the pages (/ask.css,
// /ask.js), and the function's files under dist/_ask/: one compact file per place, an index, the
// text of How we count and the glossary (methods.json), and the handler bundled into one module
// that api/ask.js re-exports. vercel.json includes
// dist/_ask/** in the function. Written whether or not this build shows the button, so the
// function and the pages never disagree about the data.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build as bundle, transform } from "esbuild";
import type { SiteData } from "../pages/data.ts";
import { ASK_DIR, askData } from "./facts.ts";
import { METHODS_FILE } from "./methods.ts";
import { methodsGuide } from "./methods-text.ts";
import { ASK_CSS_PATH, ASK_JS_PATH } from "./mount.ts";

const HERE = import.meta.dirname;

/** Writes the browser files and the function's data and code. */
export async function writeAsk(data: SiteData, dist: string): Promise<void> {
  const out = join(dist, ASK_DIR);
  await mkdir(join(out, "places"), { recursive: true });
  const facts = askData(data);
  await writeFile(
    join(out, "index.json"),
    JSON.stringify({ index: facts.index, updated: facts.updated }),
  );
  await writeFile(join(out, METHODS_FILE), JSON.stringify(methodsGuide(data)));
  await mkdir(join(out, "payees"), { recursive: true });
  await mkdir(join(out, "local"), { recursive: true });
  await mkdir(join(out, "agencies"), { recursive: true });
  await Promise.all([
    ...facts.places.map((p) => writeFile(join(out, "places", `${p.id}.json`), JSON.stringify(p))),
    // Every payee, for search_payees and agency_payees: read only when a question needs them.
    ...(facts.payees ?? []).map((p) =>
      writeFile(join(out, "payees", `${p.id}.json`), JSON.stringify(p)),
    ),
    // A state's local governments, for get_local: read only when a question needs them.
    ...(facts.local ?? []).map((l) =>
      writeFile(join(out, "local", `${l.id}.json`), JSON.stringify(l)),
    ),
    // A place's agencies joined across its records, for get_agency.
    ...(facts.agencies ?? []).map((a) =>
      writeFile(join(out, "agencies", `${a.id}.json`), JSON.stringify(a)),
    ),
  ]);
  const css = await transform(await readFile(join(HERE, "ask.css"), "utf8"), {
    loader: "css",
    minify: true,
    target: "chrome120",
  });
  await Promise.all([
    writeFile(join(dist, ASK_CSS_PATH.slice(1)), css.code),
    bundle({
      entryPoints: [join(HERE, "client.ts")],
      outfile: join(dist, ASK_JS_PATH.slice(1)),
      bundle: true,
      minify: true,
      format: "iife",
      target: "es2022",
      logLevel: "silent",
    }),
    bundle({
      entryPoints: [join(HERE, "handler.ts")],
      outfile: join(out, "handler.mjs"),
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node22",
      logLevel: "silent",
    }),
  ]);
}
