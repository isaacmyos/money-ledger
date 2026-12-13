// Download the budget documents of the State of South Dakota one at a time, two seconds apart,
// before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/sd/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 46 --offline
//
// Each download is made exactly as the shared downloader makes it (lib/fetch.ts: curl with the
// honest User-Agent and no other header, after the robots.txt guard). The one difference:
// mylrc.sdlegislature.gov answers with "Content-Encoding: gzip" whether or not the client asks for
// it, so the bytes curl saves are the gzip transfer encoding of the PDF. Those bytes are decoded
// here (zlib, decompression only; nothing is run), the result must be a PDF, and the PDF is what is
// cached and hashed in the manifest (data/raw-manifests/budgets-46.json). Only files the cache does
// not already hold are requested. Pass document ids to fetch only those.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { sha256Hex } from "../../lib/hash.ts";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { readManifest, sortedManifest, type RawFileEntry } from "../../lib/manifest.ts";
import { assertRobotsAllowedSync } from "../../lib/robots.ts";
import { userAgent } from "../../lib/useragent.ts";
import { DOCUMENTS } from "./documents.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PLACE_ID = "46";
const DELAY_MS = 2_000;
const MAX_BYTES = 400 * 1024 * 1024;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The PDF in a response body: as is, or decoded from the gzip transfer encoding. */
export function pdfFromBody(body: Buffer, url: string): Buffer {
  const pdf =
    body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body, { maxOutputLength: MAX_BYTES }) : body;
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-")
    throw new Error(`${url} did not return a PDF`);
  return pdf;
}

function download(url: string): Buffer {
  assertRobotsAllowedSync(url);
  const dir = mkdtempSync(join(tmpdir(), "budgets-46-"));
  const out = join(dir, "body");
  try {
    execFileSync(
      "curl",
      ["-sS", "-f", "-L", "--retry", "3", "--max-time", "900", "-A", userAgent(), "-o", out, url],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
    return pdfFromBody(readFileSync(out), url);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const only = new Set(process.argv.slice(2));
  const manifestPath = join(ROOT, "data", "raw-manifests", `budgets-${PLACE_ID}.json`);
  const manifest = readManifest(manifestPath, `budgets-${PLACE_ID}`);
  const today = new Date().toISOString().slice(0, 10);
  for (const d of DOCUMENTS) {
    if (only.size > 0 && !only.has(d.id)) continue;
    const relPath = `data/raw/budgets/${PLACE_ID}/${d.file}`;
    const absPath = join(ROOT, relPath);
    const known = manifest.entries.find((e) => e.url === d.url);
    if (known && existsSync(absPath) && sha256Hex(readFileSync(absPath)) === known.sha256) {
      if (known.label !== d.title || known.path !== relPath) {
        manifest.entries.splice(manifest.entries.indexOf(known), 1, {
          ...known,
          label: d.title,
          path: relPath,
        });
        await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
      }
      continue;
    }
    await sleep(DELAY_MS);
    console.log(`downloading ${d.url}`);
    const pdf = download(d.url);
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, pdf);
    const sha256 = sha256Hex(pdf);
    if (known && known.sha256 !== sha256)
      console.log(`upstream file changed since ${known.retrieved}: ${d.url}`);
    const entry: RawFileEntry = {
      url: d.url,
      label: d.title,
      path: relPath,
      retrieved: known?.sha256 === sha256 ? known.retrieved : today,
      sha256,
      bytes: pdf.length,
    };
    if (known) manifest.entries.splice(manifest.entries.indexOf(known), 1, entry);
    else manifest.entries.push(entry);
    await writeJsonIfChanged(manifestPath, sortedManifest(manifest));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
