// The feedback form and the inbox in the browser. The site builds with an inbox token into its
// own folder (the main e2e build has none, so no page there shows the form) and is served on its
// own port; /api/feedback and /api/feedback-admin are mocked, as ask.spec.ts mocks /api/ask, so
// nothing is stored. Checks: the form is on every page but the inbox, loads cleanly under the
// production Content-Security-Policy, fits the screen and passes axe at 390 and 1280 px, empty
// and with each status; it works from the keyboard, counts characters and announces through its
// status line; and the inbox keeps its token in memory only.
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { z } from "zod";
import { parseJson } from "../shared/read-json.ts";
import { axeProblems } from "./axe.ts";

const port = Number(process.env.ML_PORT ?? 4300) + 800;
const dist = join(tmpdir(), `money-ledger-e2e-feedback-${process.pid}`);
const base = `http://localhost:${port}`;
const TOKEN = "e2e-placeholder-inbox-token";
let server: ChildProcess | undefined;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  // Without Ask, so the pages here differ from the main build by the form alone.
  const env: NodeJS.ProcessEnv = { ...process.env, ML_DIST: dist, FEEDBACK_ADMIN_TOKEN: TOKEN };
  delete env.ANTHROPIC_API_KEY;
  execFileSync("npm", ["run", "-s", "build"], { env, stdio: "ignore" });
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
  throw new Error("the feedback build's server didn't start");
});

test.afterAll(async () => {
  server?.kill();
  // A full build is about 550 MB; left behind, a few runs fill the disk.
  await rm(dist, { recursive: true, force: true });
});

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** What the form posts: a JSON object. */
const sentBody = z.record(z.string(), z.unknown());

/** Answers /api/feedback with `status` and `body`, recording what each request sent. */
async function mockFeedback(
  page: Page,
  status = 200,
  body: unknown = { ok: true },
): Promise<Record<string, unknown>[]> {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/feedback", async (route) => {
    sent.push(parseJson(route.request().postData() ?? "{}", sentBody, "the form's request"));
    await route.fulfill({ status, json: body });
  });
  return sent;
}

const status = (page: Page) => page.locator(".fb-status");

for (const width of [390, 1280]) {
  test.describe(`the form at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    for (const path of ["/", "/mn/", "/mn/workforce/", "/about/", "/404.html"])
      test(`${path} has the form, loads cleanly, fits and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        await page.goto(base + path);
        const form = page.locator("form[data-feedback]");
        await form.scrollIntoViewIfNeeded();
        await expect(form).toBeVisible();
        await expect(page.getByRole("textbox", { name: /A wrong number/ })).toBeVisible();
        await expect(
          page.getByRole("textbox", { name: "Email for a reply (optional)" }),
        ).toBeVisible();
        // The honeypot is neither seen nor reachable.
        await expect(page.locator(".fb-hp input")).not.toBeInViewport();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        expect(await axeProblems(page)).toEqual([]);
        expect(errors).toEqual([]);
      });

    test("works from the keyboard: checks, counts, sends and announces", async ({ page }) => {
      const errors = watchErrors(page);
      const sent = await mockFeedback(page);
      await page.goto(`${base}/mn/workforce/`);
      const msg = page.locator("#fb-msg");
      await msg.focus();
      // Too short: the status line says why, the field is marked, and keeps focus.
      await page.keyboard.type("Hi");
      await expect(page.locator(".fb-count")).toHaveText("2 / 2,000");
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(page.locator(".fb-send")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(status(page)).toHaveText("Please write at least 10 characters.");
      await expect(status(page)).toHaveAttribute("role", "status");
      await expect(msg).toHaveAttribute("aria-invalid", "true");
      await expect(msg).toBeFocused();
      expect(await axeProblems(page)).toEqual([]);
      // A bad email is caught before sending.
      await page.keyboard.type(" — the 2024 total looks doubled.");
      await page.locator("#fb-email").fill("not-an-email");
      await page.locator("#fb-email").press("Enter");
      await expect(status(page)).toHaveText("That email address doesn’t look right.");
      await expect(page.locator("#fb-email")).toBeFocused();
      expect(sent).toEqual([]);
      // Sent: the page's path goes with it, the honeypot is empty, and the form clears.
      await page.locator("#fb-email").fill("reader@example.org");
      await page.locator("#fb-email").press("Enter");
      await expect(status(page)).toHaveText("Thank you. Your message was sent.");
      expect(sent).toEqual([
        {
          message: "Hi — the 2024 total looks doubled.",
          email: "reader@example.org",
          page: "/mn/workforce/",
          website: "",
        },
      ]);
      await expect(msg).toHaveValue("");
      await expect(page.locator(".fb-count")).toHaveText("0 / 2,000");
      expect(await axeProblems(page)).toEqual([]);
      expect(errors).toEqual([]);
    });

    test("says when the limit is near, and shows the server's reason for a refusal", async ({
      page,
    }) => {
      await mockFeedback(page, 429, {
        error: "You've sent several messages. Please try again in an hour.",
      });
      await page.goto(`${base}/`);
      const msg = page.locator("#fb-msg");
      await msg.fill("x".repeat(1950));
      await expect(page.locator(".fb-count")).toHaveText("1,950 / 2,000");
      await expect(page.locator(".fb-count")).toHaveClass(/is-near/);
      await expect(status(page)).toHaveText("50 characters left.");
      // maxlength stops typing at the limit.
      await msg.fill("y".repeat(2000));
      await msg.press("End");
      await page.keyboard.type("zzz");
      await expect(msg).toHaveValue("y".repeat(2000));
      await expect(status(page)).toHaveText("That’s the most this form takes.");
      await page.locator(".fb-send").click();
      await expect(status(page)).toHaveText(
        "You've sent several messages. Please try again in an hour.",
      );
      await expect(status(page)).toHaveClass(/is-bad/);
      expect(await axeProblems(page)).toEqual([]);
    });
  });
}

const ITEMS = [
  {
    id: "m2",
    at: "2026-12-17T15:04:00Z",
    page: "/mn/workforce/",
    message: "The 2024 payroll total looks doubled.\nSecond line <b>not bold</b>.",
    email: "reader@example.org",
    read: false,
  },
  {
    id: "m1",
    at: "2026-12-16T09:30:00Z",
    page: "/",
    message: "A broken link on the home page.",
    read: true,
  },
];

/** The inbox's API, mocked: the right token lists ITEMS; POSTs are recorded. */
async function mockInbox(page: Page): Promise<{ auth: string[]; posts: unknown[] }> {
  const seen = { auth: [] as string[], posts: [] as unknown[] };
  await page.route("**/api/feedback-admin", async (route) => {
    const auth = route.request().headers().authorization ?? "";
    seen.auth.push(auth);
    if (auth !== `Bearer ${TOKEN}`)
      return route.fulfill({ status: 401, json: { error: "That token isn't right." } });
    if (route.request().method() === "GET")
      return route.fulfill({ json: { items: structuredClone(ITEMS) } });
    seen.posts.push(JSON.parse(route.request().postData() ?? "{}"));
    return route.fulfill({ json: { ok: true } });
  });
  return seen;
}

for (const width of [390, 1280]) {
  test.describe(`the inbox at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test("asks for the token, lists messages as text, marks read and deletes", async ({ page }) => {
      const errors = watchErrors(page);
      const seen = await mockInbox(page);
      await page.goto(`${base}/inbox/`);
      expect(await page.locator('meta[name="robots"]').getAttribute("content")).toBe(
        "noindex, nofollow",
      );
      await expect(page.locator("form[data-feedback]")).toHaveCount(0);
      expect(await axeProblems(page)).toEqual([]);
      // A wrong token: refused, and the field is ready again.
      await page.getByLabel("Inbox token").fill("wrong-token-wrong-token");
      await page.getByLabel("Inbox token").press("Enter");
      await expect(page.locator("#inbox-status")).toHaveText("That token isn't right.");
      await expect(page.getByLabel("Inbox token")).toBeFocused();
      // The right one: the list, newest first, with the reader's text shown as text.
      await page.getByLabel("Inbox token").fill(TOKEN);
      await page.getByLabel("Inbox token").press("Enter");
      await expect(page.locator("#inbox-count")).toHaveText("2 messages, 1 unread");
      await expect(page.locator("#inbox-count")).toBeFocused();
      await expect(page.getByLabel("Inbox token")).toBeHidden();
      const items = page.locator(".inbox-item");
      await expect(items).toHaveCount(2);
      await expect(items.first().locator(".inbox-msg")).toHaveText(ITEMS[0]?.message ?? "");
      await expect(items.first().locator("b")).toHaveCount(0);
      await expect(items.first().locator('a[href="/mn/workforce/"]')).toBeVisible();
      await expect(items.first().locator('a[href="mailto:reader@example.org"]')).toBeVisible();
      await expect(items.first()).toContainText("December 17, 2026");
      expect(await axeProblems(page)).toEqual([]);
      // The token is in memory only: nothing in storage, cookies or the address.
      const stored = await page.evaluate(() => ({
        local: localStorage.length,
        session: sessionStorage.length,
        cookie: document.cookie,
        href: location.href,
      }));
      expect(stored).toEqual({ local: 0, session: 0, cookie: "", href: `${base}/inbox/` });
      expect((await page.locator("#inbox-token").inputValue()) === "").toBe(true);
      // Mark read, then delete with two presses; focus moves to the next message.
      await items.first().getByRole("button", { name: "Mark read" }).click();
      await expect(page.locator("#inbox-count")).toHaveText("2 messages, 0 unread");
      await expect(items.first().getByRole("button", { name: "Mark unread" })).toBeVisible();
      await items.first().getByRole("button", { name: "Delete" }).click();
      await expect(page.locator("#inbox-status")).toHaveText(
        "Press the button again to delete this message.",
      );
      await items.first().getByRole("button", { name: "Delete for good?" }).click();
      await expect(items).toHaveCount(1);
      await expect(page.locator("#inbox-count")).toHaveText("1 message, 0 unread");
      await expect(items.first().getByRole("button", { name: "Mark unread" })).toBeFocused();
      expect(seen.posts).toEqual([
        { action: "read", id: "m2", read: true },
        { action: "delete", id: "m2" },
      ]);
      expect(seen.auth.filter((a) => a === `Bearer ${TOKEN}`).length).toBe(3);
      // Lock: back to the token field. A reload forgets the token too.
      await page.getByRole("button", { name: "Lock" }).click();
      await expect(page.getByLabel("Inbox token")).toBeFocused();
      await expect(items).toHaveCount(0);
      await page.reload();
      await expect(page.getByLabel("Inbox token")).toBeVisible();
      await expect(page.locator("#inbox-box")).toBeHidden();
      expect(errors.filter((e) => !e.includes("401"))).toEqual([]);
    });
  });
}

/** Every page of the build, by path, with its HTML. */
async function pages(dir: string, at = ""): Promise<[string, string][]> {
  const out: [string, string][] = [];
  for (const e of await readdir(join(dir, at), { withFileTypes: true })) {
    const rel = join(at, e.name);
    if (e.isDirectory() && !e.name.startsWith("_")) out.push(...(await pages(dir, rel)));
    else if (e.isFile() && e.name.endsWith(".html"))
      out.push([rel, await readFile(join(dir, rel), "utf8")]);
  }
  return out;
}

test("every page in the build with a token has the form once, except the inbox", async () => {
  test.setTimeout(180_000);
  const all = await pages(dist);
  expect(all.length).toBeGreaterThan(100);
  const wrong = all
    .filter(([path, html]) => {
      const n = html.split('<form class="fb-form" data-feedback="/api/feedback"').length - 1;
      return path === join("inbox", "index.html") ? n !== 0 : n !== 1;
    })
    .map(([path]) => path);
  expect(wrong.slice(0, 20)).toEqual([]);
});
