import { chromium } from "@playwright/test";
const [base, ...paths] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
for (const w of [1280, 375]) {
  const p = await b.newPage({ viewport: { width: w, height: 800 } });
  for (const path of paths) {
    await p.goto(base + path);
    const r = await p.evaluate(() => [...document.querySelectorAll("main h2, main h3")].map((h) => `${Math.round(h.getBoundingClientRect().top + scrollY)} ${h.textContent?.trim().slice(0, 60)}`));
    console.log(w, path, "\n  " + r.join("\n  "));
  }
}
await b.close();
