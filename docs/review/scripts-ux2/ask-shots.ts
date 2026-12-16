// UX review 2: the Ask AI drawer in its states, with /api/ask mocked (no model is called).
// Usage: npx tsx docs/review/scripts-ux2/ask-shots.ts <baseURL of a build with ANTHROPIC_API_KEY set> <outDir>
// States: open (suggestions), an answer, the per-address limit (429), a network failure; at 1280
// and 375 px, light and dark. Also prints where focus goes after a suggestion is chosen.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:4802";
const OUT = process.argv[3] ?? "/tmp/ux2-ask";

const ANSWER = {
  text: "Minnesota's state government had **60,373 employees** on June 30, 2026. The largest agency was Minnesota State Colleges and Universities, with 13,746.\n\n- Median full-time salary: $85,796\n- Wages paid in fiscal 2026: $5.3 billion\n\nSee [the Workforce tab](/mn/workforce/).",
  sources: [{ label: "Minnesota: workforce", href: "/mn/workforce/" }],
  check: "verified",
};

type Mode = "answer" | "limit" | "offline";

async function mock(page: Page, mode: Mode): Promise<void> {
  await page.route("**/api/ask", async (route) => {
    if (mode === "offline") return route.abort("internetdisconnected");
    if (mode === "limit")
      return route.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({
          error: "You've asked a lot of questions. Try again in an hour.",
          code: "ip_limit",
        }),
      });
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: `event: step\ndata: {"label":"Looking up Minnesota's workforce"}\n\nevent: answer\ndata: ${JSON.stringify(ANSWER)}\n\n`,
    });
  });
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  for (const path of ["/mn/workforce/", "/mn/agencies/", "/methods/"]) {
    const tag = path.replace(/\//g, "_").replace(/^_|_$/g, "");
    for (const width of [1280, 375]) {
      for (const scheme of ["light", "dark"] as const) {
        const ctx = await browser.newContext({
          viewport: { width, height: width === 1280 ? 800 : 812 },
          colorScheme: scheme,
        });
        for (const mode of ["open", "answer", "limit", "offline"] as const) {
          if (scheme === "dark" && mode !== "answer") continue;
          const page = await ctx.newPage();
          if (mode !== "open") await mock(page, mode);
          await page.goto(BASE + path);
          await page.locator(".ask-open").click();
          await page.locator("#ask-ai[open]").waitFor();
          await page.waitForTimeout(500); // the sheet's slide-in
          if (mode !== "open") {
            await page.locator(".ask-chip").first().click();
            await page.waitForTimeout(400);
            if (width === 1280 && scheme === "light")
              console.log(
                path,
                mode,
                "focus after a suggestion:",
                await page.evaluate(() => {
                  const a = document.activeElement;
                  return a === null ? "none" : `${a.tagName.toLowerCase()}.${a.className}`;
                }),
                "retry:",
                await page.locator(".ask-retry").count(),
                "suggested:",
                await page.$$eval(".ask-chip", (cs) => cs.map((c) => c.textContent).join(" | ")),
              );
          }
          await page.screenshot({ path: join(OUT, `${tag}-${mode}-${width}-${scheme}.jpg`), quality: 70 });
          await page.close();
        }
        await ctx.close();
      }
    }
  }
  await browser.close();
}

await main();
