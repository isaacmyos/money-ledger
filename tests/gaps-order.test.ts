// data/gaps.json has two writers (pipeline/payroll/gaps.ts and pipeline/local/gaps.ts) and entries
// added by hand or by other layers. Each writer's --check compares the whole file, so all of them
// must keep one order, orderGaps: grouped by dataset, each group in its own order.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { orderGaps, validateGapsFile, type GapDataset } from "../schema/gaps.ts";

const file = validateGapsFile(
  JSON.parse(readFileSync(join(import.meta.dirname, "..", "data", "gaps.json"), "utf8")),
);

describe("data/gaps.json order", () => {
  it("is grouped by dataset in the shared order", () => {
    const order = (gs: readonly { placeId: string; dataset: GapDataset }[]): string[] =>
      gs.map((g) => `${g.dataset} ${g.placeId}`);
    expect(order(file.gaps)).toEqual(order(orderGaps(file.gaps)));
  });

  it("keeps each dataset's own order and drops nothing", () => {
    const gaps = [
      { dataset: "payroll", placeId: "b" },
      { dataset: "checkbook", placeId: "z" },
      { dataset: "payroll", placeId: "a" },
      { dataset: "budget", placeId: "y" },
    ] as const;
    expect(orderGaps(gaps).map((g) => `${g.dataset} ${g.placeId}`)).toEqual([
      "checkbook z",
      "budget y",
      "payroll b",
      "payroll a",
    ]);
  });
});
