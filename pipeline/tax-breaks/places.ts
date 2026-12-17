// The states whose tax expenditure reports are built (docs/tax-breaks-method.md says why each
// other state isn't, and data/gaps.json, dataset "tax_breaks", tells readers).
import { california } from "./ca/place.ts";
import type { TaxBreaksPlace } from "./lib/place.ts";
import { massachusetts } from "./ma/place.ts";
import { minnesota } from "./mn/place.ts";
import { northCarolina } from "./nc/place.ts";
import { newYork } from "./ny/place.ts";
import { ohio } from "./oh/place.ts";
import { texas } from "./tx/place.ts";

export const TAX_BREAK_PLACES: readonly TaxBreaksPlace[] = [
  california,
  massachusetts,
  minnesota,
  newYork,
  northCarolina,
  ohio,
  texas,
];
