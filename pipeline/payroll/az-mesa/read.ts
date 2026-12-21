// Read Mesa's cached server-side counts (fetch.ts) into the shared row shapes (lib/types.ts). The
// roster has no employee key or name; it has a row for each current employee, so each counted row
// is its own person, keyed by its group and its place in it (kept in memory, never written). A
// missing column, a blank department or title, or a count that isn't a whole number stops the run.
import { cellText, count } from "../lib/counted.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";

/** A checkbox column: SODA answers it as a JSON boolean, the other cells as text. */
const departmentRows = z.array(
  z.object({ department: z.string().optional(), sworn: z.boolean(), n: z.string() }),
);

/** departments.json (employees by department and sworn status). */
export function readDepartments(path: string): { department: string; sworn: boolean; n: number }[] {
  return readJson(path, departmentRows).map((r, i) => {
    const where = `${path} row ${i + 1}`;
    const department = cellText(r.department);
    if (department === "") throw new Error(`${where}: blank department`);
    return { department, sworn: r.sworn, n: count(r.n, where) };
  });
}

/**
 * A job title marked part-time or seasonal in its own words ("RECREATION ASST - PT-NB",
 * "LIFEGUARD - SEASONAL-NB"). Read only for the notes: a title isn't an appointment type.
 */
export const PART_TIME_TITLE = /(^|[^A-Z])PT([^A-Z]|$)|PART[ -]?TIME/;
export const SEASONAL_TITLE = /SEASONAL/;
