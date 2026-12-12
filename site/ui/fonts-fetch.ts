// Downloads the site's fonts into site/static/fonts/, checking every byte against the hashes
// pinned in site/ui/fonts.ts: the npm tarball first, then each file taken from it. Run it only to
// change a font; the files are committed, so the build never needs the network.
//
//   npx tsx site/ui/fonts-fetch.ts
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { FONT_FILES, FONT_PACKAGES } from "./fonts.ts";

const OUT = join(import.meta.dirname, "..", "static", "fonts");

const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

/** The files of a tar archive, by path (ustar headers; enough for an npm package). */
function untar(tar: Buffer): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (let at = 0; at + 512 <= tar.length;) {
    const header = tar.subarray(at, at + 512);
    const name = header.subarray(0, 100).toString("utf8").replace(/\0.*$/s, "");
    if (name === "") break;
    const prefix = header.subarray(345, 500).toString("utf8").replace(/\0.*$/s, "");
    const size = parseInt(header.subarray(124, 136).toString("utf8").trim() || "0", 8);
    const path = prefix === "" ? name : `${prefix}/${name}`;
    files.set(path.replace(/^package\//, ""), tar.subarray(at + 512, at + 512 + size));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const licenses: string[] = [];
  for (const pkg of FONT_PACKAGES) {
    const base = pkg.name.split("/")[1] ?? pkg.name;
    const url = `https://registry.npmjs.org/${pkg.name}/-/${base}-${pkg.version}.tgz`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const tgz = Buffer.from(await response.arrayBuffer());
    if (sha256(tgz) !== pkg.sha256)
      throw new Error(`${url}: sha256 ${sha256(tgz)}, pinned ${pkg.sha256}`);
    const files = untar(gunzipSync(tgz));
    for (const font of FONT_FILES.filter((f) => f.package === pkg.name)) {
      const bytes = files.get(font.from);
      if (bytes === undefined) throw new Error(`${pkg.name}: no ${font.from}`);
      if (sha256(bytes) !== font.sha256)
        throw new Error(`${font.from}: sha256 ${sha256(bytes)}, pinned ${font.sha256}`);
      await writeFile(join(OUT, font.file), bytes);
      console.log(`${font.file}: ${bytes.length} bytes, sha256 ok`);
    }
    const license = files.get("LICENSE");
    if (license === undefined) throw new Error(`${pkg.name}: no LICENSE`);
    licenses.push(`${pkg.name} ${pkg.version}\n\n${license.toString("utf8").trim()}\n`);
  }
  // Both faces are under the SIL Open Font License; it travels beside them.
  await writeFile(join(OUT, "OFL.txt"), licenses.join("\n\n"));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
