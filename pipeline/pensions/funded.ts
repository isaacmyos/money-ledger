// Funded status of a group of systems in one year: the GASB 67 figures summed over the systems
// that reported both, with the share of the group's assets they hold, and every system left out.
import type { PensionAmount, PensionSystem, StatePensionFile } from "../../schema/pensions.ts";
import type { BuiltSystem } from "./systems.ts";

type FundedYear = StatePensionFile["funded"][number];

const ratio4 = (n: number) => Math.round(n * 10_000) / 10_000;
const valueOf = (a: PensionAmount) => (a.kind === "value" ? a.amount : null);

export interface GroupMember {
  built: BuiltSystem;
  /** Set when the system was expected this year but isn't in Census's file. */
  missing?: true;
}

export function fundedYear(year: number, members: readonly GroupMember[]): FundedYear {
  let fnp = 0;
  let tpl = 0;
  let reporting = 0;
  let coveredAssets = 0;
  let allAssets = 0;
  const excluded: FundedYear["excluded"] = [];
  for (const { built, missing } of members) {
    const id = built.system.censusId;
    const y: PensionSystem["years"][number] | undefined = built.system.years.find(
      (x) => x.surveyYear === year,
    );
    if (missing || !y) {
      excluded.push({ censusId: id, reason: "not in Census's unit file this year" });
      continue;
    }
    const repeats = built.duplicateOf.get(year);
    if (repeats !== undefined) {
      excluded.push({ censusId: id, reason: `looks like a second listing of ${repeats}` });
      continue;
    }
    const assets = valueOf(y.assets) ?? 0;
    allAssets += assets;
    const f = valueOf(y.gasb.fiduciaryNetPosition);
    const t = valueOf(y.gasb.totalPensionLiability);
    if (f === null || t === null) {
      excluded.push({ censusId: id, reason: "did not report both GASB figures" });
    } else if (!built.fundedUsable.get(year)) {
      excluded.push({ censusId: id, reason: "reported figures fail a consistency check" });
    } else {
      fnp += f;
      tpl += t;
      reporting++;
      coveredAssets += assets;
    }
  }
  const has = reporting > 0;
  return {
    surveyYear: year,
    systemsReporting: reporting,
    systemsTotal: members.length,
    assetsCovered: allAssets > 0 ? ratio4(coveredAssets / allAssets) : null,
    fiduciaryNetPosition: has ? { kind: "value", amount: fnp } : { kind: "not_reported" },
    totalPensionLiability: has ? { kind: "value", amount: tpl } : { kind: "not_reported" },
    unfundedLiability: has ? { kind: "value", amount: tpl - fnp } : { kind: "not_reported" },
    fundedRatio: has && tpl > 0 ? ratio4(fnp / tpl) : null,
    excluded,
  };
}
