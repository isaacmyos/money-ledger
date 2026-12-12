// "Who runs what" for a city, from evidence only:
// - direct: Census records the city government's own spending on the service (current
//   operations or capital outlay). For schools and colleges, Census's government units list must
//   also count a school system or college as part of the city: a city can fund education programs
//   without running schools.
// - separate_body: Census's government units list shows no school system that is part of the
//   city, so its public schools are run by another government. Used for K-12 only, where public
//   provision is universal.
// - unknown: everything else. A city that records no spending on a service doesn't provide it
//   itself, but the data doesn't show whether another government, a private company or no one
//   does, so we don't say.
// - not_provided is never assigned: Census data cannot show that no one provides a service.
import {
  SERVICES,
  type Responsibilities,
  type Service,
  type ServiceStatus,
  type SourceRef,
} from "../../schema/types.ts";
import { SERVICE_ITEMS } from "./mapping.ts";
import { listOf, titleCase } from "./names.ts";
import { CITY_SCHOOL_SYSTEMS, POST_SECONDARY, type DependentSystem } from "./schools.ts";
import type { UnitItem } from "./units.ts";

const SERVICE_LABELS: Record<Service, string> = {
  k12_schools: "elementary and secondary education",
  higher_education: "higher education",
  hospitals: "hospitals",
  police: "police protection",
  fire: "fire protection",
  corrections: "corrections",
  transit: "a transit system",
  water_utility: "a water utility",
  electric_utility: "an electric utility",
  sewer: "sewerage",
  housing: "housing and community development",
  public_welfare: "public welfare",
};

export interface ResponsibilityInputs {
  placeId: string;
  items: Map<string, UnitItem>;
  surveyYear: number;
  unitsSourceId: string;
  govUnitsSourceId: string;
  dependentSystems: ReadonlyMap<string, DependentSystem>;
  sheetName: string;
}

/**
 * Items the city itself reported (or Census took from another source). An item Census estimated
 * (flag I) is no evidence that the city runs a service: Charleston, South Carolina has no electric
 * utility, and its only electric item is Census's estimate (QA cities-b).
 */
const positive = (items: Map<string, UnitItem>, codes: readonly string[]) =>
  codes.filter((c) => (items.get(c)?.amount ?? 0) > 0 && items.get(c)?.flag !== "I");

/**
 * Utilities a city doesn't run although Census has items for them, checked one by one (QA round,
 * December 2026). Anchorage sold Municipal Light & Power to Chugach Electric Association on
 * October 30, 2020 (finding:anchorage-utility-sale); its electric items since are $0.2-2.5 million a
 * year of remnants. Charleston, South Carolina is served by Dominion Energy and runs no electric
 * utility; its electric items are $5.3 million in survey 2023 and Census's estimate in 2024.
 */
export const NOT_RUN: Readonly<Record<string, readonly Service[]>> = {
  "0203000": ["electric_utility"],
  "4513330": ["electric_utility"],
};

export function buildResponsibilities(input: ResponsibilityInputs): Responsibilities {
  const services = {} as Record<Service, ServiceStatus>;
  const receipts = {} as Record<Service, SourceRef | null>;
  const schools = CITY_SCHOOL_SYSTEMS[input.placeId];
  const systems = (schools?.systems ?? []).map((id) => {
    const s = input.dependentSystems.get(id);
    if (!s) throw new Error(`${input.placeId}: dependent school system ${id} is missing`);
    return s;
  });
  const colleges = systems.filter((s) => s.level === POST_SECONDARY);
  const schoolSystems = systems.filter((s) => s.level !== POST_SECONDARY);

  for (const service of SERVICES) {
    const spent = positive(input.items, SERVICE_ITEMS[service]);
    const label = SERVICE_LABELS[service];
    const own = (): SourceRef => ({
      sourceId: input.unitsSourceId,
      items: spent,
      note: `Census records the city government's own spending on ${label}.`,
    });

    if (service === "k12_schools" || service === "higher_education") {
      const linked = service === "k12_schools" ? schoolSystems : colleges;
      if (linked.length > 0) {
        if (spent.length === 0) {
          throw new Error(
            `${input.placeId}: Census counts ${listOf(linked.map((s) => s.name))} as part of the city, but the city reports no ${label} spending`,
          );
        }
        services[service] = "direct";
        receipts[service] = {
          sourceId: input.govUnitsSourceId,
          items: linked.map((s) => s.censusId),
          note: [
            `Census counts ${listOf(linked.map((s) => titleCase(s.name)))} as part of the city government, and its finance data records the city's ${label} spending (${spent.join(", ")}).`,
            schools?.note,
          ]
            .filter(Boolean)
            .join(" "),
        };
      } else if (service === "k12_schools") {
        services[service] = "separate_body";
        receipts[service] = {
          sourceId: input.govUnitsSourceId,
          items: [input.sheetName],
          note: `Census's list of dependent school systems has none that is part of this city government, so its public schools are run by another government (a school district, a county or the state).${spent.length > 0 ? ` Census also records some K-12 education spending by the city itself (${spent.join(", ")}), shown in its finances.` : ""}`,
        };
      } else {
        services[service] = "unknown";
        receipts[service] = null;
      }
      continue;
    }

    if (spent.length > 0 && !(NOT_RUN[input.placeId] ?? []).includes(service)) {
      services[service] = "direct";
      receipts[service] = own();
    } else {
      services[service] = "unknown";
      receipts[service] = null;
    }
  }
  return { placeId: input.placeId, services, receipts };
}
