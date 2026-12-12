// One screenshot: npx tsx docs/review/scripts-polish/shot1.ts <url> <out.png> <width> <light|dark> [full] [clickSelector]
import { chromium } from "playwright";
const [url, out, w, scheme, full, click] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await b.newPage({ viewport: { width: Number(w), height: Number(w) === 390 ? 844 : 900 }, colorScheme: scheme as "light" | "dark" });
await p.goto(url!, { waitUntil: "networkidle" });
if (click) { await p.click(click); await p.waitForTimeout(300); }
await p.screenshot({ path: out!, fullPage: full === "full", animations: "disabled" });
await b.close();
