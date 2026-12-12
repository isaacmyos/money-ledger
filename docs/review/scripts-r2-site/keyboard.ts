// Review round 2: keyboard-only checks of the map, compare, filters, popovers and drawers, a
// focus-indicator sweep, and a no-JavaScript pass. Prints one line per check.
// Usage: npx tsx docs/review/scripts-r2-site/keyboard.ts [baseURL]
import { chromium, type Page } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:4173";
const out: string[] = [];
const log = (ok: boolean, what: string, detail = "") => out.push(`${ok ? "PASS" : "FAIL"} ${what}${detail ? `: ${detail}` : ""}`);

const FOCUS_INFO = `(() => {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  const s = getComputedStyle(e);
  const shape = e.querySelector && e.querySelector(".map-shape");
  const ss = shape ? getComputedStyle(shape) : null;
  const parentHas = e.parentElement && e.parentElement.matches(":has(:focus-visible)") ? getComputedStyle(e.parentElement).outlineStyle : "none";
  const r = e.getBoundingClientRect();
  return {
    tag: e.tagName, cls: String(e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className),
    text: (e.textContent || e.getAttribute("aria-label") || "").trim().replace(/\\s+/g, " ").slice(0, 50),
    href: e.getAttribute("href"),
    outline: s.outlineStyle + " " + s.outlineWidth, shadow: s.boxShadow,
    shapeStroke: ss ? ss.stroke + " " + ss.strokeWidth : null, parentOutline: parentHas,
    visible: r.width > 0 && r.height > 0 && r.bottom > -1,
  };
})()`;

async function tabUntil(page: Page, test: (i: Record<string, string | null> | null) => boolean, max = 400): Promise<number> {
  for (let i = 1; i <= max; i++) {
    await page.keyboard.press("Tab");
    const info = (await page.evaluate(FOCUS_INFO)) as Record<string, string | null> | null;
    if (test(info)) return i;
  }
  return -1;
}

async function main(): Promise<void> {
  const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();

    // 1. Focus indicator on every tab stop of a few pages.
    for (const path of ["/", "/mn/", "/transparency/", "/audit-findings/", "/mn/audit-findings/", "/compare/", "/tx/austin/"]) {
      await page.goto(BASE + path);
      const seen = new Set<string>();
      const noRing: string[] = [];
      let stops = 0;
      for (let i = 0; i < 600; i++) {
        await page.keyboard.press("Tab");
        const f = (await page.evaluate(FOCUS_INFO)) as Record<string, string | boolean | null> | null;
        if (f === null) break;
        const key = `${String(f["tag"])}|${String(f["cls"])}|${String(f["text"])}|${String(f["href"])}`;
        if (seen.has(key)) break;
        seen.add(key);
        stops++;
        const ring =
          !String(f["outline"]).startsWith("none") ||
          String(f["shadow"]) !== "none" ||
          (f["shapeStroke"] !== null && !String(f["shapeStroke"]).endsWith(" 0px")) ||
          f["parentOutline"] !== "none";
        if (!ring) noRing.push(`${String(f["tag"])}.${String(f["cls"])} "${String(f["text"])}"`);
        if (!f["visible"]) noRing.push(`(invisible) ${String(f["tag"])}.${String(f["cls"])} "${String(f["text"])}"`);
      }
      log(noRing.length === 0, `focus ring on every tab stop of ${path} (${stops} stops)`, noRing.slice(0, 6).join("; "));
    }

    // 2. Map: reach Minnesota by keyboard and open it.
    for (const path of ["/", "/transparency/"]) {
      await page.goto(BASE + path);
      const n = await tabUntil(page, (f) => f !== null && (f["href"] ?? "").includes("/mn/") && (f["cls"] ?? "").includes("map-state"));
      log(n > 0, `${path} map: Minnesota reachable by Tab`, `after ${n} presses`);
      if (n > 0) {
        await Promise.all([page.waitForURL(/\/mn\//), page.keyboard.press("Enter")]);
        log(page.url().includes("/mn/"), `${path} map: Enter opens Minnesota`, page.url());
      }
      // The list alternative: open the disclosure and switch the sort by keyboard.
      await page.goto(BASE + path);
      const s = await tabUntil(page, (f) => f !== null && (f["cls"] ?? "").includes("map-list-summary"));
      if (s > 0) {
        await page.keyboard.press("Enter");
        const open = await page.evaluate(`document.querySelector("details.map-list")?.open ?? false`);
        await page.keyboard.press("Tab");
        const radio = (await page.evaluate(FOCUS_INFO)) as Record<string, string> | null;
        await page.keyboard.press("ArrowRight");
        const firstVisible = await page.evaluate(`(() => { const rows = [...document.querySelectorAll("details.map-list li, details.map-list tr")].filter(r => r.offsetParent !== null); return rows.slice(0,3).map(r => r.textContent.trim().replace(/\\s+/g," ").slice(0,40)); })()`);
        log(Boolean(open), `${path} map list opens with Enter`, `next focus ${radio?.["tag"] ?? ""} ${radio?.["text"] ?? ""}; after ArrowRight first rows: ${JSON.stringify(firstVisible)}`);
      } else log(false, `${path} map list summary reachable`);
    }

    // 3. Compare picker by keyboard.
    await page.goto(BASE + "/compare/");
    const sel = await tabUntil(page, (f) => f !== null && f["tag"] === "SELECT");
    if (sel > 0) {
      // Type-ahead picks an option on a focused native select without opening it.
      await page.keyboard.type("Minn");
      await page.keyboard.press("Tab");
      await page.keyboard.type("Wisc");
      // Enter on a native select doesn't submit a form; Tab on to the Compare button.
      const b = await tabUntil(page, (f) => f !== null && f["tag"] === "BUTTON" && (f["text"] ?? "").startsWith("Compare"), 20);
      log(b > 0, "compare: Compare button reachable after the selects", `after ${b} more presses`);
      await Promise.all([page.waitForURL(/s=/), page.keyboard.press("Enter")]);
      await page.waitForLoadState("load");
      await page.waitForTimeout(800);
      const h1 = await page.locator("h1").textContent();
      log(page.url().includes("s=mn") && page.url().includes("s=wi"), "compare: pick two states and submit by keyboard", `${page.url()} h1="${h1 ?? ""}"`);
      const focusAfter = (await page.evaluate(FOCUS_INFO)) as Record<string, string> | null;
      log(true, "compare: focus after result renders", focusAfter === null ? "body (reader starts at top; result not announced unless live)" : `${focusAfter["tag"]} ${focusAfter["text"]}`);
    } else log(false, "compare: select reachable");

    // 4. Places filter.
    await page.goto(BASE + "/places/");
    await page.locator("#places-search").focus();
    await page.keyboard.type("port");
    const shown = await page.evaluate(`[...document.querySelectorAll("#places li")].filter(r => !r.hidden).map(r => r.textContent.trim().replace(/\\s+/g, " "))`);
    const status = await page.locator("#places-status").textContent().catch(() => null);
    log((shown as string[]).length > 0, "places filter by typing", `${JSON.stringify(shown)} status="${status ?? "(none)"}"`);
    await Promise.all([page.waitForURL(/q=port/), page.keyboard.press("Enter")]);
    await page.waitForLoadState("load");
    log(true, "places filter: Enter with several matches", page.url());

    // 5. Audit-findings sort radios.
    await page.goto(BASE + "/audit-findings/");
    const r = await tabUntil(page, (f) => f !== null && f["tag"] === "INPUT" && (f["cls"] ?? "").includes("st-opt"));
    log(r > 0, "audit-findings: sort control reachable by Tab", `after ${r}`);

    // 6. Popover: open with Enter, close with Escape, focus returns.
    await page.goto(BASE + "/mn/");
    const p = await tabUntil(page, (f) => f !== null && (f["cls"] ?? "").includes("fig--tap"));
    if (p > 0) {
      await page.keyboard.press("Enter");
      const opened = await page.evaluate(`document.querySelectorAll(":popover-open").length`);
      await page.keyboard.press("Escape");
      const closed = await page.evaluate(`document.querySelectorAll(":popover-open").length`);
      const back = (await page.evaluate(FOCUS_INFO)) as Record<string, string> | null;
      log(opened === 1 && closed === 0 && (back?.["cls"] ?? "").includes("fig"), "popover: Enter opens, Escape closes, focus returns", `opened=${String(opened)} closed=${String(closed)} focus=${back?.["cls"] ?? "none"}`);
    }

    // 7. Drawer: "Everything else" opens a modal dialog by keyboard and Escape closes it.
    const d = await tabUntil(page, (f) => f !== null && (f["cls"] ?? "").includes("drawer-link"));
    if (d > 0) {
      await page.keyboard.press("Enter");
      const open = await page.evaluate(`!!document.querySelector("dialog[open]")`);
      const inside = await page.evaluate(`document.activeElement?.closest("dialog") !== null`);
      await page.keyboard.press("Escape");
      const after = await page.evaluate(`!!document.querySelector("dialog[open]")`);
      const back = (await page.evaluate(FOCUS_INFO)) as Record<string, string> | null;
      log(Boolean(open) && Boolean(inside) && !after, "drawer: Enter opens modal, focus inside, Escape closes", `focus after: ${back?.["cls"] ?? "none"}`);
    }

    // 8. Without JavaScript.
    const nojs = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
    const q = await nojs.newPage();
    for (const path of ["/", "/mn/", "/compare/mn-wi/", "/transparency/", "/mn/audit-findings/", "/federal/"]) {
      await q.goto(BASE + path);
      const info = (await q.evaluate(`(() => ({
        h1: document.querySelector("h1")?.textContent?.trim().slice(0, 80),
        jsOnlyVisible: [...document.querySelectorAll(".js-only")].filter(e => e.offsetParent !== null).length,
        tablesVisible: [...document.querySelectorAll("table")].filter(e => e.offsetParent !== null).length,
        chartsVisible: [...document.querySelectorAll(".chart-svg")].filter(e => e.offsetParent !== null).length,
        bothDollarViews: [...document.querySelectorAll(".dollars [data-view]")].length,
        overflow: document.documentElement.scrollWidth - innerWidth,
        textLen: document.body.innerText.length,
      }))()`)) as Record<string, unknown>;
      log(true, `no-JS ${path}`, JSON.stringify(info));
    }
    await q.goto(BASE + "/compare/?s=mn&s=wi");
    const noJsCompare = await q.locator("main").innerText();
    log(/Minnesota/.test(noJsCompare) && /Wisconsin/.test(noJsCompare.slice(0, 2000)), "no-JS compare picker result (?s=mn&s=wi)", noJsCompare.slice(0, 200).replace(/\s+/g, " "));
    await q.goto(BASE + "/places/?q=austin");
    log(true, "no-JS search ?q=austin", (await q.locator("main").innerText()).slice(0, 160).replace(/\s+/g, " "));
    await q.screenshot({ path: "/tmp/nojs-places.png" });
    await nojs.close();
  } finally {
    await browser.close();
  }
  console.log(out.join("\n"));
}

main().catch((e: unknown) => {
  console.error(e);
  process.exitCode = 1;
});
