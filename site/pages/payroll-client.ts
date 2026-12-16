// Sorts and filters the table of every job title on /<place>/workforce/jobs/ (pages/payroll.ts,
// jobsPage). The build bundles it to /payroll.js; only that page loads it. Without it the page
// is the full table, largest first, and the find form still submits.

/** A cell's figure: "1,329", "$70,950", "$101M", "9.4%"; a dash sorts last. */
function figure(text: string): number {
  const m = /^\$?([\d,.]+)\s*([KMBT]?)/.exec(text.trim());
  if (m === null) return -Infinity;
  const n = Number((m[1] ?? "").replace(/,/g, ""));
  const scale = { "": 1, K: 1e3, M: 1e6, B: 1e9, T: 1e12 }[m[2] ?? ""] ?? 1;
  return Number.isFinite(n) ? n * scale : -Infinity;
}

function init(): void {
  const table = document.getElementById("pr-jobs-table") as HTMLTableElement | null;
  const input = document.getElementById("pr-find") as HTMLInputElement | null;
  const body = table?.tBodies[0];
  if (table === null || input === null || body === undefined) return;
  const empty = document.getElementById("pr-jobs-empty");
  // The first rows show until "Show all"; a search shows every match, so the control steps aside.
  const fold = Number(table.dataset["fold"] ?? "") || 0;
  const more = document.getElementById("pr-jobs-more");
  const status = document.getElementById("pr-jobs-status");
  const heads = [...(table.tHead?.rows[0]?.cells ?? [])];
  const rows = [...body.rows].map((r) => ({
    r,
    name: (r.cells[0]?.textContent ?? "").trim().toLowerCase(),
    nums: [...r.cells].slice(1).map((c) => figure(c.textContent ?? "")),
  }));

  const sortBy = (col: number) => {
    const sorted = [...rows].sort((a, b) =>
      col === 0
        ? a.name < b.name
          ? -1
          : a.name > b.name
            ? 1
            : 0
        : (b.nums[col - 1] ?? 0) - (a.nums[col - 1] ?? 0) || (a.name < b.name ? -1 : 1),
    );
    body.append(...sorted.map((x) => x.r));
    if (fold > 0) sorted.forEach((x, i) => x.r.classList.toggle("st-x", i >= fold));
    heads.forEach((h, i) => {
      if (i === col) h.setAttribute("aria-sort", col === 0 ? "ascending" : "descending");
      else h.removeAttribute("aria-sort");
    });
  };

  const apply = () => {
    const words = input.value.trim().toLowerCase();
    let shown = 0;
    for (const x of rows) {
      x.r.hidden = words !== "" && !x.name.includes(words);
      if (!x.r.hidden) shown++;
    }
    if (fold > 0) {
      table.classList.toggle("pr-all", words !== "");
      if (more !== null) more.hidden = words !== "";
    }
    if (empty !== null) empty.hidden = shown > 0;
    if (status !== null)
      status.textContent = words === "" ? "" : `${shown} job title${shown === 1 ? "" : "s"} shown`;
  };

  for (const b of document.querySelectorAll<HTMLButtonElement>(".pr-sort button"))
    b.addEventListener("click", () => {
      for (const o of document.querySelectorAll(".pr-sort button"))
        o.setAttribute("aria-pressed", String(o === b));
      sortBy(Number(b.dataset["col"] ?? 1));
    });
  input.addEventListener("input", apply);
  input.form?.addEventListener("submit", (e) => {
    e.preventDefault();
    apply();
  });
  const q = new URLSearchParams(location.search).get("q");
  if (q !== null && input.value === "") input.value = q;
  heads[1]?.setAttribute("aria-sort", "descending");
  apply();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();

// A module, so its names stay its own.
export {};
