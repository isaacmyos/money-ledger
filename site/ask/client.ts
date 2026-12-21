// The Ask drawer's script (built to /ask.js, deferred, only on pages with the Ask button). ui.js
// opens and closes the drawer (a modal <dialog>: focus stays inside, Escape closes it, focus goes
// back to the button); this sends questions to /api/ask, shows the lookup steps as they stream
// in, and renders the checked answer with its sources. The answer's Markdown is built as DOM
// nodes, never as HTML, and only links to the site's own pages (or https pages the tools gave)
// are kept.
//
// /api/ask's answers are cast to AnswerEvent, not parsed with a schema: zod would not fit a page's
// 50 KB of JavaScript, and every field is checked where it is used (a missing one shows nothing).

interface Source {
  label: string;
  href: string;
}

interface AnswerEvent {
  code?: string;
  text?: string;
  sources?: Source[];
  check?: string;
  truncated?: boolean;
  error?: string;
  label?: string;
}

const MAX_HISTORY = 2;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className !== undefined) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

const safeHref = (href: string): boolean =>
  (href.startsWith("/") && !href.startsWith("//")) || href.startsWith("https://");

/** **bold** and [words](href), as nodes. */
function inline(parent: HTMLElement, text: string): void {
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0;
    if (i > at) parent.append(text.slice(at, i));
    if (m[1] !== undefined) parent.append(el("strong", undefined, m[1]));
    else if (m[2] !== undefined && m[3] !== undefined && safeHref(m[3])) {
      const a = el("a", undefined, m[2]);
      a.href = m[3];
      parent.append(a);
    } else parent.append(m[2] ?? "");
    at = i + m[0].length;
  }
  if (at < text.length) parent.append(text.slice(at));
}

/** Paragraphs and bullet lists: the Markdown the answers are asked to use. */
function markdown(text: string): DocumentFragment {
  const out = document.createDocumentFragment();
  for (const block of text.replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (lines.length === 0) continue;
    const items = lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l));
    if (items) {
      const list = el(/^\s*\d/.test(lines[0] ?? "") ? "ol" : "ul");
      for (const l of lines) {
        const li = el("li");
        inline(li, l.replace(/^\s*([-*•]|\d+\.)\s+/, ""));
        list.append(li);
      }
      out.append(list);
    } else {
      const p = el("p");
      inline(p, lines.join(" ").replace(/^#+\s*/, ""));
      out.append(p);
    }
  }
  return out;
}

function init(): void {
  // ASK_DRAWER_ID in mount.ts, written out so the page templates stay out of this script.
  const dialog = document.getElementById("ask-ai");
  const form = dialog?.querySelector<HTMLFormElement>(".ask-form");
  const input = dialog?.querySelector<HTMLTextAreaElement>("#ask-q");
  const log = dialog?.querySelector<HTMLElement>(".ask-log");
  const hello = dialog?.querySelector<HTMLElement>(".ask-hello");
  const send = form?.querySelector<HTMLButtonElement>(".ask-send");
  if (!dialog || !form || !input || !log || !hello || !send) return;

  const past: { q: string; a: string }[] = [];
  let busy = false;
  // A mouse or trackpad: the question box takes focus. On a touch screen that would raise the
  // keyboard over the suggestions, so focus stays where the drawer put it.
  const fine = matchMedia("(pointer: fine)").matches;

  const scroll = () => {
    log.scrollTop = log.scrollHeight;
  };

  async function ask(question: string): Promise<void> {
    const q = question.replace(/\s+/g, " ").trim();
    if (q === "" || busy || !log || !send || !hello) return;
    busy = true;
    send.disabled = true;
    hello.hidden = true;
    const asked = el("p", "ask-q", q);
    log.append(asked);
    const box = el("div", "ask-a");
    box.setAttribute("aria-busy", "true");
    const steps = el("ul", "ask-steps");
    steps.setAttribute("aria-hidden", "true");
    const wait = el("p", "ask-wait", "Looking it up…");
    box.append(steps, wait);
    log.append(box);
    scroll();

    // A failure that asking again may fix (the connection, a busy or failing server) offers to;
    // a limit or a refused question doesn't.
    const fail = (message: string, retry = false) => {
      wait.remove();
      box.append(el("p", "ask-err", message));
      if (!retry) return;
      const again = el("button", "ask-retry", "Try again");
      again.type = "button";
      again.addEventListener("click", () => {
        if (busy) return;
        asked.remove();
        box.remove();
        void ask(q);
      });
      box.append(again);
    };
    let answered = "";
    try {
      const r = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ q, history: past.slice(-MAX_HISTORY), page: location.pathname }),
      });
      if (
        !r.ok ||
        !(r.headers.get("Content-Type") ?? "").includes("event-stream") ||
        r.body === null
      ) {
        let d: AnswerEvent = {};
        try {
          d = (await r.json()) as AnswerEvent;
        } catch {
          // Not JSON: the general message below.
        }
        fail(
          d.error ?? "Something went wrong getting an answer.",
          r.status >= 500 && d.code !== "off" && d.code !== "no_data",
        );
      } else {
        const reader = r.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        const handle = (block: string) => {
          let event = "message";
          let data = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) data += line.slice(5).trim();
          }
          let d: AnswerEvent;
          try {
            d = JSON.parse(data || "{}") as AnswerEvent;
          } catch {
            return;
          }
          if (event === "step" && d.label) {
            steps.append(el("li", undefined, d.label));
            scroll();
          } else if (event === "answer" && typeof d.text === "string") {
            answered = d.text;
            wait.remove();
            box.append(markdown(d.text));
            if (d.truncated)
              box.append(el("p", "ask-note", "The answer was cut short. Ask for the rest."));
            const sources = (d.sources ?? []).filter((s) => safeHref(s.href));
            if (sources.length > 0) {
              const wrap = el("div", "ask-src");
              wrap.append(el("p", "ask-src-h", "Sources on this site"));
              const ul = el("ul");
              for (const s of sources) {
                const li = el("li");
                const a = el("a", undefined, s.label);
                a.href = s.href;
                li.append(a);
                ul.append(li);
              }
              wrap.append(ul);
              box.append(wrap);
            }
            box.append(
              el(
                "p",
                "ask-note",
                d.check === "fallback"
                  ? "These figures are quoted straight from the site's data."
                  : "Every number was checked against the site's data.",
              ),
            );
            scroll();
          } else if (event === "error") fail(d.error ?? "Something went wrong.", true);
        };
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let i: number;
          while ((i = buffer.indexOf("\n\n")) >= 0) {
            handle(buffer.slice(0, i));
            buffer = buffer.slice(i + 2);
          }
        }
        if (buffer.trim() !== "") handle(buffer);
        if (answered === "" && box.querySelector(".ask-err") === null)
          fail("Something went wrong getting an answer.", true);
      }
    } catch {
      fail("Couldn't reach Ask AI. Check your connection.", true);
    }
    if (answered !== "") past.push({ q, a: answered });
    if (past.length > MAX_HISTORY) past.shift();
    box.removeAttribute("aria-busy");
    busy = false;
    send.disabled = false;
    scroll();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value;
    input.value = "";
    void ask(q);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  dialog.addEventListener("click", (e) => {
    const chip = (e.target as Element).closest<HTMLElement>("[data-ask-q]");
    if (chip === null) return;
    // The suggestions hide once a question is asked: focus moves on rather than falling to the
    // page behind (the question box, or the conversation on a touch screen).
    void ask(chip.dataset.askQ ?? "");
    (fine ? input : log).focus({ preventScroll: true });
  });
  // Focus trap: the modal keeps the page behind it inert, and Tab wraps around inside the drawer
  // rather than leaving for the browser's own controls.
  dialog.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = [
      ...dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((x) => x.getClientRects().length > 0);
    const first = items[0];
    const last = items.at(-1);
    if (first === undefined || last === undefined) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
  // Opening the drawer puts the cursor in the question box, with a mouse or trackpad.
  document.addEventListener("click", (e) => {
    if ((e.target as Element).closest('[data-drawer="ask-ai"]') !== null)
      requestAnimationFrame(() => {
        if (fine && (dialog as HTMLDialogElement).open) input.focus();
      });
  });
}

init();
