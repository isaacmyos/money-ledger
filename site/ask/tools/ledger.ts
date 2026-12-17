// A place's payee ledger (every payee its checkbook paid), for search_payees and agency_payees.
import type { AskPayees, AskPlace } from "../facts.ts";
import { findPlace } from "../places.ts";
import type { Facts, ToolOutput } from "./define.ts";
import { gapResult } from "./why-missing.ts";

export const PEOPLE_NOTE =
  "People are never named: every payment to a person is one total, Payments to individuals (names not shown).";

/** The place and its payee ledger, or why there is none. */
export function ledgerOf(
  facts: Facts,
  placeQuery: string,
): { ok: true; place: AskPlace; l: AskPayees } | { ok: false; out: ToolOutput } {
  const place = findPlace(facts, placeQuery);
  if ("error" in place) return { ok: false, out: place };
  if (place.kind === "federal")
    return { ok: false, out: { error: "This site has no federal checkbook or payees." } };
  if (place.checkbook === null) return { ok: false, out: gapResult(place, "checkbook") };
  const l = facts.payees?.(place.id) ?? null;
  if (l === null)
    return {
      ok: false,
      out: {
        error: `The site lists only ${place.name}'s largest payees; call get_checkbook for them.`,
      },
    };
  return { ok: true, place, l };
}
