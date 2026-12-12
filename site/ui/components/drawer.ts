// Details open in a drawer: a side sheet on wide screens, a bottom sheet on phones.
// Built on <dialog>, so focus is trapped and Escape closes it natively. The opener is a real link
// to #id, so without JavaScript the drawer still opens in place via :target.
import { cx, esc } from "../html.ts";
import { icon } from "../icons.ts";

export interface DrawerProps {
  id: string;
  title: string;
  /** Trusted HTML. */
  body: string;
  /** One line under the title. */
  description?: string | undefined;
}

export function drawer({ id, title, body, description }: DrawerProps): string {
  const titleId = `${id}-title`;
  const desc = description === undefined ? "" : `<p class="drawer-desc">${esc(description)}</p>`;
  return `<dialog class="drawer" id="${esc(id)}" aria-labelledby="${esc(titleId)}" closedby="any">
<div class="drawer-sheet">
<header class="drawer-head">
<div><h2 class="drawer-title" id="${esc(titleId)}">${esc(title)}</h2>${desc}</div>
<form method="dialog"><button class="drawer-close" data-drawer-close>${icon("close")}<span class="sr">Close</span></button></form>
</header>
<div class="drawer-body">
${body}
</div>
</div>
</dialog>`;
}

export interface DrawerLinkProps {
  target: string;
  /** Trusted HTML for the link's content. */
  content: string;
  className?: string | undefined;
}

export function drawerLink({ target, content, className }: DrawerLinkProps): string {
  return `<a class="${cx("drawer-link", className)}" href="#${esc(target)}" data-drawer="${esc(target)}" aria-haspopup="dialog">${content}</a>`;
}
