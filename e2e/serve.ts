// Tiny static server for e2e, so no extra dependency is needed. It sends the production headers,
// read from vercel.json rather than restated, so a Content-Security-Policy violation fails e2e
// first. ML_DIST picks the folder and ML_PORT the port (playwright.config.ts sets both per run).
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = process.env["ML_DIST"] ?? join(process.cwd(), "dist");
const port = Number(process.env["ML_PORT"] ?? 4173);

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}
const vercel = JSON.parse(
  readFileSync(new URL("../vercel.json", import.meta.url), "utf8"),
) as VercelConfig;
const production = Object.fromEntries(
  vercel.headers.flatMap((h) => h.headers).map((h) => [h.key.toLowerCase(), h.value]),
);

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".webmanifest": "application/manifest+json",
};

createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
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
    res.writeHead(404, { ...production, "content-type": types[".html"] as string }).end(body);
  }
}).listen(port);
