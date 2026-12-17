// Tiny static server for e2e, so no extra dependency is needed. It sends the production headers,
// read from vercel.json rather than restated, so a Content-Security-Policy violation fails e2e
// first. ML_DIST picks the folder and ML_PORT the port (playwright.config.ts sets both per run).
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { PRODUCTION_HEADERS as production, REDIRECTS } from "./headers.ts";

const root = process.env.ML_DIST ?? join(process.cwd(), "dist");
const port = Number(process.env.ML_PORT ?? 4173);

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
};

async function serve(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  // Moved addresses, as vercel.json redirects them.
  const moved = REDIRECTS.find((r) => r.pattern.test(path));
  if (moved !== undefined) {
    res.writeHead(moved.status, { ...production, location: moved.to(path) }).end();
    return;
  }
  let file = join(root, path);
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, {
      ...production,
      "content-type": types[extname(file)] ?? "application/octet-stream",
    });
    res.end(body);
  } catch {
    // Like Vercel: an unknown address gets the site's own 404 page.
    const body = await readFile(join(root, "404.html")).catch(() => Buffer.from("Not found"));
    res.writeHead(404, { ...production, "content-type": "text/html; charset=utf-8" }).end(body);
  }
}

createServer((req, res) => void serve(req, res)).listen(port);
