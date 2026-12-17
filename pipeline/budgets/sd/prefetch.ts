// Download the budget documents of the State of South Dakota one at a time, two seconds apart,
// before the runner reads them from the cache:
//
//   npx tsx pipeline/budgets/sd/prefetch.ts && npx tsx pipeline/budgets/run.ts --place 46 --offline
//
// Each download is made as the shared budget downloader makes it (../lib/fetch.ts: curl with the
// honest User-Agent and no other header, after the robots.txt guard), with one difference:
// mylrc.sdlegislature.gov answers with "Content-Encoding: gzip" whether or not the client asks for
// it, so the bytes curl receives are the gzip transfer encoding of the PDF. Those bytes are decoded
// (zlib, decompression only; nothing is run), the result must be a PDF, and the PDF is what is
// cached and hashed in the manifest (data/raw-manifests/budgets/46.json). Pass document ids to
// fetch only those.
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { curl } from "../../lib/fetch/index.ts";
import { prefetchDocuments } from "../lib/prefetch.ts";
import { DOCUMENTS } from "./documents.ts";

const HOST = "mylrc.sdlegislature.gov";
const DELAY_MS = 2_000;
const MAX_BYTES = 400 * 1024 * 1024;

/** The PDF in a response body: as is, or decoded from the gzip transfer encoding. */
export function pdfFromBody(body: Buffer, url: string): Buffer {
  const pdf =
    body[0] === 0x1f && body[1] === 0x8b ? gunzipSync(body, { maxOutputLength: MAX_BYTES }) : body;
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-")
    throw new Error(`${url} did not return a PDF`);
  return pdf;
}

async function* decodedPdf(body: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of body) chunks.push(chunk);
  yield pdfFromBody(Buffer.concat(chunks), HOST);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  await prefetchDocuments({
    placeId: "46",
    documents: DOCUMENTS,
    delayMs: DELAY_MS,
    transport: curl({ transform: decodedPdf }),
  });
