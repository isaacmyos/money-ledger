// The inbox page's script (/inbox.js; inbox-page.ts draws the page). The token lives in one
// variable in this closure: never in localStorage, sessionStorage, a cookie or the address, so
// closing or reloading the tab forgets it. Messages are drawn with textContent only, so nothing a
// reader wrote can run as HTML. The admin API's answers are cast, not parsed with a schema: zod
// would not fit a page's 50 KB of JavaScript, and the API is this site's own (admin.ts).
import { FEEDBACK_ADMIN_API } from "./config.ts";
import { statusOf } from "../../shared/http-status.ts";

interface Item {
  id: string;
  at: string;
  page: string;
  message: string;
  email?: string;
  read: boolean;
}

const when = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" });
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls !== "") e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function init(): void {
  const login = document.getElementById("inbox-login");
  const input = document.getElementById("inbox-token");
  const status = document.getElementById("inbox-status");
  const box = document.getElementById("inbox-box");
  const list = document.getElementById("inbox-list");
  const count = document.getElementById("inbox-count");
  const reload = document.getElementById("inbox-reload");
  const lockBtn = document.getElementById("inbox-lock");
  if (
    !(login instanceof HTMLFormElement) ||
    !(input instanceof HTMLInputElement) ||
    !status ||
    !box ||
    !list ||
    !count ||
    !reload ||
    !lockBtn
  )
    return;

  let token = "";
  const say = (text: string, bad = false): void => {
    status.textContent = text;
    status.classList.toggle("is-bad", bad);
  };

  async function api(method: "GET" | "POST", body?: unknown): Promise<{ items?: Item[] }> {
    const r = await fetch(FEEDBACK_ADMIN_API, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const d = (await r.json().catch(() => ({}))) as { error?: unknown; items?: Item[] };
    if (!r.ok)
      throw Object.assign(
        new Error(typeof d.error === "string" ? d.error : "Something went wrong."),
        { status: r.status },
      );
    return d;
  }

  function lock(text = ""): void {
    token = "";
    list?.replaceChildren();
    if (box) box.hidden = true;
    login?.removeAttribute("hidden");
    say(text, text !== "");
    if (input instanceof HTMLInputElement) input.focus();
  }

  function heading(items: readonly Item[]): void {
    const unread = items.filter((i) => !i.read).length;
    if (count)
      count.textContent =
        items.length === 0
          ? "No messages"
          : `${items.length} message${items.length === 1 ? "" : "s"}, ${unread} unread`;
  }

  function render(items: Item[]): void {
    heading(items);
    list?.replaceChildren(...items.map((it) => row(it, items)));
  }

  function row(it: Item, items: Item[]): HTMLLIElement {
    const li = el("li", it.read ? "inbox-item is-read" : "inbox-item");
    const meta = el("p", "inbox-meta");
    const state = el("span", "inbox-state", it.read ? "Read" : "Unread");
    meta.append(state, " · ", when(it.at));
    // Only a path on this site becomes a link; the server accepts nothing else.
    if (it.page.startsWith("/") && !it.page.startsWith("//")) {
      const a = el("a", "", it.page);
      a.href = it.page;
      meta.append(" · ", a);
    }
    if (it.email !== undefined && it.email !== "") {
      const a = el("a", "", it.email);
      a.href = `mailto:${encodeURIComponent(it.email).replace(/%40/g, "@")}`;
      meta.append(" · ", a);
    }
    const tools = el("p", "inbox-tools");
    const mark = el("button", "fb-btn", it.read ? "Mark unread" : "Mark read");
    mark.type = "button";
    const del = el("button", "fb-btn", "Delete");
    del.type = "button";
    tools.append(mark, del);
    li.append(meta, el("p", "inbox-msg", it.message), tools);

    const toggleRead = async (): Promise<void> => {
      try {
        await api("POST", { action: "read", id: it.id, read: !it.read });
        it.read = !it.read;
        li.classList.toggle("is-read", it.read);
        state.textContent = it.read ? "Read" : "Unread";
        mark.textContent = it.read ? "Mark unread" : "Mark read";
        heading(items);
        say(it.read ? "Marked read." : "Marked unread.");
      } catch (e) {
        fail(e);
      }
    };
    mark.addEventListener("click", () => void toggleRead());
    // Two presses: the first asks, the second deletes.
    let armed = false;
    const remove = async (): Promise<void> => {
      if (!armed) {
        armed = true;
        del.textContent = "Delete for good?";
        say("Press the button again to delete this message.");
        return;
      }
      try {
        await api("POST", { action: "delete", id: it.id });
        const next = li.nextElementSibling ?? li.previousElementSibling;
        li.remove();
        items.splice(items.indexOf(it), 1);
        heading(items);
        say("Deleted.");
        // Focus goes to the neighbouring message's first button, or the heading.
        const target = next?.querySelector("button") ?? count;
        if (target instanceof HTMLElement) {
          if (target === count) count.tabIndex = -1;
          target.focus();
        }
      } catch (e) {
        fail(e);
      }
    };
    del.addEventListener("click", () => void remove());
    return li;
  }

  function fail(e: unknown): void {
    const code = statusOf(e);
    const text = e instanceof Error ? e.message : "Something went wrong.";
    // A wrong token or a lockout: back to the token field, with the reason.
    if (code === 401 || code === 429) lock(text);
    else say(text, true);
  }

  async function load(): Promise<void> {
    say("Loading…");
    try {
      const d = await api("GET");
      login?.setAttribute("hidden", "");
      if (box) box.hidden = false;
      render(d.items ?? []);
      say("");
      if (count) {
        count.tabIndex = -1;
        count.focus();
      }
    } catch (e) {
      fail(e);
    }
  }

  login.addEventListener("submit", (e) => {
    e.preventDefault();
    token = input.value.trim();
    // The field is cleared at once: the token stays only in the variable above.
    input.value = "";
    if (token === "") return say("Paste the inbox token.", true);
    void load();
  });
  reload.addEventListener("click", () => void load());
  lockBtn.addEventListener("click", () => lock());
}

document.addEventListener("DOMContentLoaded", init);
