/* global document, innerWidth */
// Runs inside each page (crawl.ts evaluates this file's text). Returns what the crawler checks.
(() => {
  const text = document.body.textContent ?? "";
  const ctx = (re) => {
    const out = [];
    for (const m of text.matchAll(re)) {
      const i = m.index ?? 0;
      out.push(
        text
          .slice(Math.max(0, i - 70), i + 40)
          .replace(/\s+/g, " ")
          .trim(),
      );
    }
    return out;
  };
  const badTokens = ctx(/\b(NaN|undefined|null|Infinity)\b|\[object Object\]/g);
  // "$0", "$0.00", "$0 per person", but not "$0.5B" or "$05".
  const zeros = ctx(/(?<![\d,.])\$0(?:\.0+)?(?![\d.,]*[1-9])(?![\d])/g);
  // A section counts as empty when, without its headings, it has no text, chart, list or table.
  const emptySections = [];
  for (const s of document.querySelectorAll("main section, main .block, main .card")) {
    const clone = s.cloneNode(true);
    for (const h of clone.querySelectorAll("h1,h2,h3,h4,header")) h.remove();
    const rest = (clone.textContent ?? "").replace(/\s+/g, " ").trim();
    const media = clone.querySelector(
      "svg:not(.icon), table, img, canvas, ul li, ol li, input, select",
    );
    if (rest.length < 3 && media === null) {
      const h = s.querySelector("h1,h2,h3,h4");
      emptySections.push(
        `${s.tagName.toLowerCase()}.${s.className}: ${h?.textContent?.trim() ?? "(no heading)"}`,
      );
    }
  }
  // Every money figure should have a source: in its own popover, or a receipt chip in an
  // enclosing block (walking up to <main>).
  const figs = [...document.querySelectorAll("main .fig")];
  const figuresWithoutReceipt = [];
  for (const f of figs) {
    const id = f.getAttribute("popovertarget");
    const pop = id === null ? null : document.getElementById(id);
    if (pop !== null && pop.querySelector(".pop-source") !== null) continue;
    let el = f.parentElement;
    let found = false;
    while (el !== null && el.tagName !== "MAIN" && el !== document.body) {
      if (el.querySelector(".pop--receipt, .pop-source") !== null) {
        found = true;
        break;
      }
      el = el.parentElement;
    }
    if (!found) {
      const label = pop?.querySelector(".pop-label")?.textContent ?? f.textContent ?? "";
      figuresWithoutReceipt.push(label.trim().slice(0, 100));
    }
  }
  return {
    title: document.title,
    links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") ?? ""),
    ids: [...document.querySelectorAll("[id]")].map((e) => e.id),
    badTokens,
    zeros,
    emptySections,
    figures: figs.length,
    receipts: document.querySelectorAll(".pop--receipt, .pop-source").length,
    figuresWithoutReceipt,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    h1: document.querySelectorAll("h1").length,
  };
})();
