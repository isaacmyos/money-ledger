// The states whose tax expenditure reports are built (docs/tax-breaks-method.md says why each
// other state isn't, and data/gaps.json, dataset "tax_breaks", tells readers).
import type { TaxBreaksPlace } from "./lib/place.ts";
import { minnesota } from "./mn/place.ts";
import { northCarolina } from "./nc/place.ts";
import { newYork } from "./ny/place.ts";

export const TAX_BREAK_PLACES: readonly TaxBreaksPlace[] = [minnesota, newYork, northCarolina];
