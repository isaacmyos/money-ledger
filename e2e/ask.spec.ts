// Ask AI in the browser. The site builds with an API key into its own folder (the main e2e build
// has none, so no page there shows the button) and is served on its own port; /api/ask is mocked,
// so no key is used and no model is called. Checks: the pages load cleanly under the production
// Content-Security-Policy and fit the screen; the drawer is a labelled modal that keeps focus
// inside, closes on Escape and gives focus back; it passes axe open and with an answer; and an
// answer shows its sources as links to the site's pages.
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { checkShell } from "./shell.ts";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const port = Number(process.env["ML_PORT"] ?? 4300) + 700;
const dist = join(tmpdir(), `money-ledger-e2e-ask-${process.pid}`);
const base = `http://localhost:${port}`;
let server: ChildProcess | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  execFileSync("npm", ["run", "-s", "build"], {
    env: { ...process.env, ML_DIST: dist, ANTHROPIC_API_KEY: "e2e-placeholder" },
    stdio: "ignore",
  });
  server = spawn("npx", ["tsx", "e2e/serve.ts"], {
    env: { ...process.env, ML_DIST: dist, ML_PORT: String(port) },
    stdio: "ignore",
  });
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(base).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("the Ask build's server didn't start");
});

test.afterAll(async () => {
  server?.kill();
  // The Ask build is about 550 MB; left behind, a few runs fill the disk.
  await rm(dist, { recursive: true, force: true });
});

const ANSWER = {
  text: "Minnesota's state government spent **$60.7 billion** in fiscal 2024, or $10,477 per resident. See [where it goes](/mn/spending/).",
  sources: [
    { label: "Minnesota: where it goes", href: "/mn/spending/" },
    { label: "Minnesota: debt", href: "/mn/debt/" },
  ],
  check: "verified",
};

async function mockAsk(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.route("**/api/ask", async (route) => {
    asked.push(route.request().postData() ?? "");
    const sse = [
      ["step", { label: "Looked up Minnesota's revenue, spending and debt" }],
      ["answer", ANSWER],
      ["done", {}],
    ]
      .map(([e, d]) => `event: ${String(e)}\ndata: ${JSON.stringify(d)}\n\n`)
      .join("");
    await route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream" },
      body: sse,
    });
  });
  return asked;
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

const inDialog = (page: Page) =>
  page.evaluate(() => document.getElementById("ask-ai")?.contains(document.activeElement) ?? false);

for (const width of [390, 1280]) {
  test.describe(`Ask at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of [
      "/",
      "/mn/",
      "/mn/minneapolis/budget/",
      "/federal/",
      "/about/",
      "/methods/",
      "/compare/ia-mn/",
      "/transparency/",
      "/places/",
      "/404.html",
    ])
      test(`${path} shows the button, loads cleanly, fits and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto(base + path);
        await page.waitForLoadState("networkidle");
        await expect(page.locator(".ask-open")).toBeVisible();
        expect(errors).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
      });

    test("the drawer opens as a labelled modal, keeps focus inside and closes on Escape", async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await page.goto(`${base}/mn/`);
      const button = page.locator(".ask-open");
      await button.click();
      const dialog = page.getByRole("dialog", { name: "Ask AI" });
      await expect(dialog).toBeVisible();
      await expect(page.locator("#ask-q")).toBeFocused();
      for (const key of [
        ...Array<string>(12).fill("Tab"),
        ...Array<string>(12).fill("Shift+Tab"),
      ]) {
        await page.keyboard.press(key);
        expect(await inDialog(page)).toBe(true);
      }
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(button).toBeFocused();
      expect(errors).toEqual([]);
    });

    test("an answer shows its steps, its sources as links and the check", async ({ page }) => {
      const errors = watchErrors(page);
      const asked = await mockAsk(page);
      await page.goto(`${base}/mn/spending/`);
      await page.locator(".ask-open").click();
      await page.locator("#ask-q").fill("How much does Minnesota spend?");
      await page.keyboard.press("Enter");
      const answer = page.locator(".ask-a").last();
      await expect(answer).toContainText("$60.7 billion");
      await expect(answer.locator("strong")).toHaveText("$60.7 billion");
      await expect(answer.locator(".ask-steps li")).toHaveText([
        "Looked up Minnesota's revenue, spending and debt",
      ]);
      await expect(answer.locator(".ask-src a")).toHaveText([
        "Minnesota: where it goes",
        "Minnesota: debt",
      ]);
      await expect(answer.locator(".ask-src a").first()).toHaveAttribute("href", "/mn/spending/");
      await expect(answer.locator(".ask-note")).toHaveText(
        "Every number was checked against the site's data.",
      );
      expect(JSON.parse(asked[0] ?? "{}")).toEqual({
        q: "How much does Minnesota spend?",
        history: [],
        page: "/mn/spending/",
      });
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("a suggested question asks it", async ({ page }) => {
      const asked = await mockAsk(page);
      await page.goto(`${base}/`);
      await page.locator(".ask-open").click();
      const chip = page.locator(".ask-chip").first();
      const q = (await chip.textContent()) ?? "";
      await chip.click();
      await expect(page.locator(".ask-q")).toHaveText(q);
      await expect(page.locator(".ask-a .ask-src a").first()).toBeVisible();
      expect(JSON.parse(asked[0] ?? "{}")["page"]).toBe("/");
    });
  });
}

test("every page in the build with a key has the shared shell and the Ask button", async () => {
  test.setTimeout(180_000);
  const r = await checkShell(dist, true);
  expect(r.pages).toBeGreaterThan(100);
  expect(r.problems.slice(0, 20)).toEqual([]);
  expect(r.headers).toBe(1);
  expect(r.footers).toBe(1);
});

test("How we count suggests questions about how the site counts, and sends its address", async ({
  page,
}) => {
  const asked = await mockAsk(page);
  await page.goto(`${base}/methods/`);
  await page.locator(".ask-open").click();
  const chip = page.locator(".ask-chip").first();
  await expect(chip).toHaveText("How do you count Medicaid spending?");
  await chip.click();
  await expect(page.locator(".ask-q")).toHaveText("How do you count Medicaid spending?");
  expect(JSON.parse(asked[0] ?? "{}")["page"]).toBe("/methods/");
});

test("a server error is shown in words", async ({ page }) => {
  await page.route("**/api/ask", (route) =>
    route.fulfill({
      status: 429,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ error: "You've asked a lot of questions. Try again in an hour." }),
    }),
  );
  await page.goto(`${base}/mn/`);
  await page.locator(".ask-open").click();
  await page.locator("#ask-q").fill("Spending?");
  await page.locator(".ask-send").click();
  await expect(page.locator(".ask-err")).toHaveText(
    "You've asked a lot of questions. Try again in an hour.",
  );
});
