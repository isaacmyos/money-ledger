// Federal money flowing into each state (and, once city places exist, each city).
// Usage: npx tsx pipeline/flows/run.ts [--offline]
// Idempotent: unchanged upstream responses produce byte-identical files and manifest.
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  ALL_AWARD_TYPES,
  FLOW_TYPES,
  type AwardType,
  type FlowType,
  type FlowsPlaceFile,
  validateFlowsNationalFile,
  validateFlowsPlaceFile,
} from "../../schema/flows.ts";
import type { Source } from "../../schema/types.ts";
import { sha256Hex } from "../lib/hash.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { type Manifest, readManifest, sortedManifest } from "../lib/manifest.ts";
import { parseVintageStateTotals } from "../lib/population.ts";
import {
  ALL_GOVERNMENT_TAG,
  AWARD_TYPE_CODES,
  GOVERNMENT_TAGS,
  PUBLIC_HIGHER_ED_TAG,
} from "./awardTypes.ts";
import { type Filters, category, filtersFor, geography } from "./api.ts";
import { type PlaceInputs, buildNational, buildPlace } from "./build.ts";
import {
  CATEGORY_URL,
  CENSUS_POPULATION_URL,
  FISCAL_YEAR,
  FLOWS_DIR,
  GEOGRAPHY_URL,
  MANIFEST_FILE,
  FAC_SEARCH_PAGE,
  PERIOD,
  RAW_REL_DIR,
  RECIPIENT_PAGE,
  RECIPIENT_URL,
  SEARCH_PAGE,
  ROOT,
  SOURCES_FILE,
  TERMS,
  TOP_PROGRAMS,
  TREND_FILE,
} from "./config.ts";
import { type RecordedContext, recordedRequest } from "../lib/fetch/index.ts";
import { DC_FIPS, STATES } from "../census/states.ts";
import { type PlaceRef, readPlaces } from "./places.ts";
import {
  FAC_FILE,
  type FacUeis,
  normalizeName,
  readFacUeis,
  splitByRecipient,
  STATE_CAPITALS,
} from "./recipients.ts";
import { centsToDollars, sumOf } from "./rounding.ts";
import { buildTrend } from "./trend.ts";
import { entryOf, itemAt, lastOf, must } from "../../shared/must.ts";
import { stampReceipts } from "../lib/receipt-stamp.ts";

const CITY_SOURCE_IDS = {
  profiles: "usaspending-recipient-profiles",
  fac: "fac-single-audit-city-ueis",
  geography: `usaspending-geography-cities-fy${FISCAL_YEAR}`,
  // A city's per-resident figures divide by its own population (the place or the counties it
  // serves), from the cities pipeline's source, not the state totals file (QA cities-a I7).
  census: "cities-census-popest-sub-est2025",
};
const SOURCE_IDS = {
  geography: `usaspending-geography-fy${FISCAL_YEAR}`,
  category: `usaspending-category-fy${FISCAL_YEAR}`,
  census: "census-popest-2025-state",
};
const AGENCY_TOLERANCE_CENTS = 500; // rows are rounded to cents one by one

const YEAR_CHOICE = `FY${FISCAL_YEAR} (${PERIOD.start} to ${PERIOD.end}) is the latest year used. It closed more than a year before this run and its award reporting is past the normal lag. FY${FISCAL_YEAR + 1} also closed on 2026-09-30, but agency submissions for September 2026 were certified only in November 2026, late corrections are still arriving, and the Census Bureau has not published a July 1, 2026 population estimate, so per-person figures would be null.`;

const NOTES = [
  "Amounts are federal obligations (new commitments recorded in the fiscal year, including modifications and deobligations), not outlays, and not money received in that year.",
  "Place is the primary place of performance recorded on the award. For grants it is usually where the recipient is located or the program operates, not where residents live or where the money is finally spent.",
  "Grants to a state government that it passes on to local governments, schools or people appear as state government here; USAspending's prime award data does not show those pass-through payments (they appear only as subawards, which are incomplete).",
  "Loans are shown as obligations, which for loans means the federal subsidy cost (it can be small or negative), not the face value of the loans.",
  "Federal awards here are grants, contracts, loans and other financial assistance. Direct payments (Social Security, Medicare and other benefits) are left out of every state and city: USAspending records Medicare Parts A, B and D where the claims contractor or plan is, not where beneficiaries live, so per-resident figures that counted them would be far too high where a contractor is based and too low elsewhere. They appear only in the national total.",
  // Review round 2, R2-M9: insurance is kept, so the note says what it holds (QA states-a 13:
  // without USAspending's type number).
  "Other financial assistance includes insurance, such as flood and crop insurance claims paid to people and businesses. Like direct payments, these can be recorded where they are processed rather than where the insured are, but they are a small part of every place's total, so they are kept.",
  "Recipient types come from USAspending's business-category tags on the recipient. Public universities are tagged as higher education, not government.",
  "Per-resident figures divide by the Census Bureau's July 1, 2025 resident population estimate, the same year as the fiscal year's closing months.",
];

/** Notes for one state where a program is recorded in it but pays for work elsewhere. */
const STATE_NOTES: Readonly<Record<string, string>> = {
  // QA states-c 18: Interior's program 15.875 is the 5th-largest "in Virginia".
  "51": "USAspending records $451 million of Interior grants under Economic, Social, and Political Development of the Territories (Assistance Listing 15.875) with Virginia as the place of performance. The program pays for development in the US territories and the freely associated states, so this money is recorded here, not spent here.",
};

/** Review I6: national organizations based in DC make its per-resident figures incomparable. */
const DC_NOTE =
  "Washington, DC is home to national organizations whose federal awards serve the whole country (the largest is Amtrak's federal grant), so the District's per-resident figures are not comparable with states'.";

const today = (): string => new Date().toISOString().slice(0, 10);

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const index = next++;
        out[index] = await fn(itemAt(items, index));
      }
    }),
  );
  return out;
}

/**
 * How awards and recipients name the city where it differs from our city name. New York City's
 * recipients are "New York" or "NYC" (its awards are matched by county, below).
 */
const AWARD_CITY_NAMES: Record<string, string> = { "3651000": "New York" };

/**
 * Cities matched by place-of-performance county (3-digit FIPS) instead of city name, because the
 * city is exactly those counties. New York City's awards are recorded under the borough and
 * neighborhood names as well as "New York" ("Brooklyn", "Bronx", "Staten Island", "Jamaica"...),
 * so a name match missed some (review M5). Its five boroughs are Bronx, Kings, New York, Queens
 * and Richmond counties.
 */
const CITY_COUNTIES: Record<string, string[]> = {
  "3651000": ["005", "047", "061", "081", "085"],
};

const NAME_MATCH_NOTE =
  "City figures use the place-of-performance city name recorded on awards, matched by name within the state; awards recorded with a different spelling or only a county are missed.";
const COUNTY_MATCH_NOTE = (city: PlaceRef): string =>
  `${city.name} is exactly its five boroughs (Bronx, Kings, New York, Queens and Richmond counties), so its figures use the place-of-performance county recorded on awards, not the city name: awards recorded under a borough or neighborhood name ("Brooklyn", "Staten Island", "Jamaica") are counted. Awards recorded with only the state are missed.`;

/** Other ways recipient names write a city ("NYC CONSUMER AFFAIRS DEPT"). */
const CITY_ABBREVIATIONS: Record<string, string[]> = {
  "0667000": ["SAN FRAN"],
  "2938000": ["KCMO"],
  "3651000": ["NYC"],
  "4260000": ["PHILA"],
  "4967000": ["SALT LAKE"],
};

/**
 * Forms of a city's name that recipients use for its departments and that the single-audit name
 * ("City of New York") doesn't cover; followed by a department word they name the city government
 * (review round 2, R2-I6). A check of every city's cached recipient searches found no other city
 * with such a department left out (docs/flows-cities-verification.md).
 */
const CITY_DEPARTMENT_PREFIXES: Record<string, string[]> = {
  "3651000": ["NEW YORK CITY", "NYC"],
};

const awardCity = (place: PlaceRef): string =>
  AWARD_CITY_NAMES[place.id] ?? place.name.replace(/ (city|town|village|CDP)$/, "");

const location = (place: PlaceRef): NonNullable<Filters["place_of_performance_locations"]> => {
  const counties = place.kind === "city" ? CITY_COUNTIES[place.id] : undefined;
  if (counties)
    return counties.map((county) => ({ country: "USA", state: place.stateCode, county }));
  return [
    {
      country: "USA",
      state: place.stateCode,
      ...(place.kind === "city" ? { city: awardCity(place) } : {}),
    },
  ];
};

type TagCents = Record<keyof typeof GOVERNMENT_TAGS, number>;

interface GrantsDetail {
  agencies: Awaited<ReturnType<typeof category>>;
  programs: Awaited<ReturnType<typeof category>>;
}

async function grantsDetail(
  ctx: RecordedContext,
  place: PlaceRef,
  grantsCents: number,
): Promise<GrantsDetail> {
  const filters = filtersFor(AWARD_TYPE_CODES.grants, {
    place_of_performance_locations: location(place),
  });
  const label = `grants ${place.name} FY${FISCAL_YEAR}`;
  const agencies = await category(
    ctx,
    "awarding_agency",
    filters,
    { limit: 100, all: true },
    `${label}, by awarding agency`,
  );
  const gap = Math.abs(sumOf(agencies.map((row) => row.cents)) - grantsCents);
  if (gap > AGENCY_TOLERANCE_CENTS) {
    throw new Error(`${place.name}: agency rows are ${gap} cents from the grants total`);
  }
  const programs = await category(
    ctx,
    "cfda",
    filters,
    { limit: TOP_PROGRAMS, all: false },
    `${label}, largest assistance listings`,
  );
  return { agencies, programs };
}

async function main(): Promise<void> {
  const ctx: RecordedContext = {
    repoRoot: ROOT,
    rawDir: RAW_REL_DIR,
    manifest: readManifest(MANIFEST_FILE, "flows"),
    today: today(),
    offline: process.argv.includes("--offline"),
  };
  const states = readPlaces("state");
  if (states.length !== 51)
    throw new Error(`Expected 50 states and DC in data/places, found ${states.length}`);

  const populationText = await recordedRequest(
    ctx,
    CENSUS_POPULATION_URL,
    null,
    "Census population estimates, vintage 2025, states",
  );
  const populationByState = parseVintageStateTotals(populationText);

  const nationalCents = {} as Record<AwardType, number>;
  const geographyCents = {} as Record<FlowType, Map<string, number>>;
  const foreignCents = {} as Record<FlowType, number>;
  for (const type of ALL_AWARD_TYPES) {
    const agencies = await category(
      ctx,
      "awarding_agency",
      filtersFor(AWARD_TYPE_CODES[type]),
      { limit: 100, all: true },
      `${type} nationwide FY${FISCAL_YEAR}, no place filter`,
    );
    nationalCents[type] = sumOf(agencies.map((row) => row.cents));
  }
  for (const type of FLOW_TYPES) {
    const codes = AWARD_TYPE_CODES[type];
    geographyCents[type] = await geography(
      ctx,
      filtersFor(codes),
      "state",
      `${type} by state FY${FISCAL_YEAR}`,
    );
    const foreign = await geography(
      ctx,
      filtersFor(codes, { place_of_performance_scope: "foreign" }),
      "country",
      `${type} by foreign country FY${FISCAL_YEAR}`,
    );
    foreignCents[type] = sumOf([...foreign.values()]);
  }

  const tagCents = new Map<string, Map<string, number>>();
  for (const tag of [...Object.values(GOVERNMENT_TAGS), ALL_GOVERNMENT_TAG, PUBLIC_HIGHER_ED_TAG]) {
    tagCents.set(
      tag,
      await geography(
        ctx,
        filtersFor(AWARD_TYPE_CODES.grants, { recipient_type_names: [tag] }),
        "state",
        `grants to recipients tagged ${tag} by state FY${FISCAL_YEAR}`,
      ),
    );
  }

  const national = validateFlowsNationalFile(
    buildNational(
      states.map((state) => ({ id: state.id, name: state.name, code: state.stateCode })),
      { nationalCents, geographyCents, foreignCents },
      { sourceIds: Object.values(SOURCE_IDS), yearChoice: YEAR_CHOICE, notes: NOTES },
    ),
    "flows national",
  );

  await pool(states, 4, async (state) => {
    const typeDollars = {} as Record<FlowType, number>;
    for (const type of FLOW_TYPES) {
      typeDollars[type] = national.byType[type].find((row) => row.id === state.id)!.amount;
    }
    const grantsCents = geographyCents.grants.get(state.stateCode) ?? 0;
    const detail = await grantsDetail(ctx, state, grantsCents);
    const recipientCents = {} as TagCents;
    for (const [group, tag] of Object.entries(GOVERNMENT_TAGS)) {
      recipientCents[group as keyof TagCents] = entryOf(tagCents, tag).get(state.stateCode) ?? 0;
    }
    const governmentCents = entryOf(tagCents, ALL_GOVERNMENT_TAG).get(state.stateCode) ?? 0;
    if (Math.abs(governmentCents - sumOf(Object.values(recipientCents))) > AGENCY_TOLERANCE_CENTS) {
      throw new Error(`${state.name}: government recipient tags overlap or leave a gap`);
    }
    const year = populationByState.get(state.id)?.get(FISCAL_YEAR);
    const input: PlaceInputs = {
      id: state.id,
      kind: "state",
      name: state.name,
      population: year === undefined ? null : { year: FISCAL_YEAR, value: year },
      typeDollars,
      grantsCents,
      ...detail,
      recipientCents,
      publicHigherEducationCents: entryOf(tagCents, PUBLIC_HIGHER_ED_TAG).get(state.stateCode) ?? 0,
    };
    const file = validateFlowsPlaceFile(
      buildPlace(input, Object.values(SOURCE_IDS), [
        ...NOTES,
        ...(state.id === DC_FIPS ? [DC_NOTE] : []),
        ...(STATE_NOTES[state.id] ? [must(STATE_NOTES[state.id], `STATE_NOTES[${state.id}]`)] : []),
      ]),
      state.name,
    );
    await writeJsonIfChanged(`${FLOWS_DIR}/${state.id}.json`, file);
  });
  await writeJsonIfChanged(`${FLOWS_DIR}/national.json`, national);

  const cities = readPlaces("city");
  const fac = readFacUeis();
  if (cities.length === 0) {
    console.log("No city places in data/places yet; skipping city flows (see docs/requests.md).");
  } else {
    await buildCities(ctx, cities, fac);
  }

  // The years before and after, on the same basis (docs/parity-mn.md, gap 10).
  const yearFiles = new Map<string, FlowsPlaceFile>(
    [...states, ...cities].map((p) => [
      p.id,
      validateFlowsPlaceFile(
        JSON.parse(readFileSync(join(FLOWS_DIR, `${p.id}.json`), "utf8")),
        p.name,
      ),
    ]),
  );
  const trend = await buildTrend(ctx, { states, cities, yearFiles, cityLocation: location });
  await writeJsonIfChanged(TREND_FILE, trend.file);

  await writeOutputs(ctx.manifest, cities.length > 0 ? fac : null, trend.sources);
}

async function buildCities(ctx: RecordedContext, cities: PlaceRef[], fac: FacUeis): Promise<void> {
  await pool(cities, 2, async (city) => {
    const typeCents = {} as Record<FlowType, number>;
    for (const type of FLOW_TYPES) {
      const rows = await category(
        ctx,
        "awarding_agency",
        filtersFor(AWARD_TYPE_CODES[type], { place_of_performance_locations: location(city) }),
        { limit: 100, all: true },
        `${type} ${city.name} FY${FISCAL_YEAR}`,
      );
      typeCents[type] = sumOf(rows.map((row) => row.cents));
    }
    // A name USAspending doesn't know returns nothing rather than an error.
    if (typeCents.grants <= 0)
      throw new Error(`${city.name}: no grants match "${awardCity(city)}"`);
    const detail = await grantsDetail(ctx, city, typeCents.grants);
    const recipientCents = {} as TagCents;
    for (const [group, tag] of Object.entries(GOVERNMENT_TAGS)) {
      const rows = await geography(
        ctx,
        filtersFor(AWARD_TYPE_CODES.grants, {
          recipient_type_names: [tag],
          place_of_performance_locations: location(city),
        }),
        "state",
        `grants to ${tag} in ${city.name}`,
      );
      recipientCents[group as keyof TagCents] = sumOf([...rows.values()]);
    }
    const phe = await geography(
      ctx,
      filtersFor(AWARD_TYPE_CODES.grants, {
        recipient_type_names: [PUBLIC_HIGHER_ED_TAG],
        place_of_performance_locations: location(city),
      }),
      "state",
      `grants to ${PUBLIC_HIGHER_ED_TAG} in ${city.name}`,
    );
    const pop = city.population[String(FISCAL_YEAR)];
    const typeDollars = Object.fromEntries(
      FLOW_TYPES.map((type) => [type, centsToDollars(typeCents[type])]),
    ) as Record<FlowType, number>;
    const input: PlaceInputs = {
      id: city.id,
      kind: "city",
      name: city.name,
      population: pop === undefined ? null : { year: FISCAL_YEAR, value: pop },
      typeDollars,
      grantsCents: typeCents.grants,
      ...detail,
      recipientCents,
      publicHigherEducationCents: sumOf([...phe.values()]),
    };
    const audit = fac.byCity.get(`${city.stateCode}|${city.name}`) ??
      fac.byCity.get(`${city.stateCode}|${awardCity(city)}`) ?? { ueis: [], names: [] };
    const stateName = STATES.find((s) => s.postal === city.stateCode)?.name;
    if (!stateName) throw new Error(`${city.name}: unknown state ${city.stateCode}`);
    const totalDollars = sumOf(Object.values(typeDollars));
    const split = await splitByRecipient(
      ctx,
      city,
      location(city),
      audit,
      stateName,
      [normalizeName(awardCity(city)), ...(CITY_ABBREVIATIONS[city.id] ?? [])],
      CITY_DEPARTMENT_PREFIXES[city.id] ?? [],
      sumOf(FLOW_TYPES.map((type) => typeCents[type])),
      totalDollars,
    );
    console.log(
      `[flows] ${city.name}: city government ${centsToDollars(sumOf(split.cityRecipients.map((r) => r.cents)))} from ${split.cityRecipients.length} recipients (${split.cityRecipients.filter((r) => r.matchedBy === "name").length} by name), ${split.family.length} UEIs under ${split.cityGovernmentUeis.join(", ")}${split.skipped.length ? `; left out ${split.skipped.join("; ")}` : ""}`,
    );
    const notes = [
      ...NOTES,
      CITY_COUNTIES[city.id] ? COUNTY_MATCH_NOTE(city) : NAME_MATCH_NOTE,
      "The headline is federal money obligated to the city government itself: recipients registered under the same federal ID (UEI) as the city's own single audit in the Federal Audit Clearinghouse, or named as the city government or one of its departments. Each recipient counted, and how it matched, is listed in this file in the repository (data/flows). Money to other public bodies, state agencies and everyone else located in the city is shown as context.",
      ...(STATE_CAPITALS.has(city.id)
        ? [
            `${city.name} is the state capital. State agencies based here receive federal money for programs across the whole state; it is shown under state government, not the city government.`,
          ]
        : []),
    ];
    const file = {
      ...buildPlace(input, [SOURCE_IDS.category, ...Object.values(CITY_SOURCE_IDS)], notes),
      byRecipient: {
        rows: split.dollars,
        total: totalDollars,
        cityGovernmentUeis: split.cityGovernmentUeis,
        cityGovernmentNames: split.names,
        cityGovernmentRecipients: split.cityRecipients.map((r) => ({
          name: r.name,
          uei: r.uei,
          amount: centsToDollars(r.cents),
          matchedBy: r.matchedBy,
        })),
        // QA cities-a I8, cities-b: in a capital most of the money is state agencies'.
        stateCapital: STATE_CAPITALS.has(city.id),
        stateGovernmentShare:
          totalDollars > 0
            ? Math.round((split.dollars.state_government / totalDollars) * 1e4) / 1e4
            : null,
      },
      headline: split.dollars.city_government,
    };
    await writeJsonIfChanged(
      `${FLOWS_DIR}/${city.id}.json`,
      validateFlowsPlaceFile(file, city.name),
    );
  });
}

function familyHash(manifest: Manifest, prefix: string): string {
  const lines = manifest.entries
    // The spot-checks and the other years of the trend have sources of their own.
    .filter((entry) => entry.url.startsWith(prefix) && !/^(spotcheck|trend)/.test(entry.label))
    .map((entry) => `${entry.url} ${entry.sha256}`)
    .sort();
  return sha256Hex(lines.join("\n"));
}

async function writeOutputs(
  manifest: Manifest,
  fac: FacUeis | null,
  trendSources: Source[],
): Promise<void> {
  const census = manifest.entries.find((entry) => entry.url === CENSUS_POPULATION_URL)!;
  const retrieved = (prefix: string): string =>
    lastOf(
      manifest.entries
        .filter((e) => e.url.startsWith(prefix) && !e.label.startsWith("trend"))
        .map((e) => e.retrieved)
        .sort(),
    );
  const sources: Source[] = [
    {
      id: SOURCE_IDS.category,
      name: "USAspending.gov (US Department of the Treasury), Spending by Category",
      dataset: `Prime award obligations by awarding agency, Assistance Listing (CFDA) and recipient, place of performance, FY${FISCAL_YEAR}. The link opens Award Search; set the same filters (time period ${PERIOD.start} to ${PERIOD.end}, award type, place of performance) to see the figures. Read through the API (POST ${CATEGORY_URL}<category>/; each request body is in data/raw-manifests/flows.json); sha256 is of the sorted list of every response's URL and sha256 there`,
      url: SEARCH_PAGE,
      coversYear: FISCAL_YEAR,
      retrieved: retrieved(CATEGORY_URL),
      sha256: familyHash(manifest, CATEGORY_URL),
      terms: TERMS,
    },
    {
      id: SOURCE_IDS.geography,
      name: "USAspending.gov (US Department of the Treasury), Spending by Geography",
      dataset: `Prime award obligations by state, by award type and recipient type, place of performance, FY${FISCAL_YEAR}. The link opens Award Search (map view); set the same filters to see the figures. Read through the API (POST ${GEOGRAPHY_URL}; each request body is in data/raw-manifests/flows.json); sha256 is of the sorted list of every response's URL and sha256 there`,
      url: SEARCH_PAGE,
      coversYear: FISCAL_YEAR,
      retrieved: retrieved(GEOGRAPHY_URL),
      sha256: familyHash(manifest, GEOGRAPHY_URL),
      terms: TERMS,
    },
    {
      id: CITY_SOURCE_IDS.geography,
      name: "USAspending.gov (US Department of the Treasury), Spending by Geography",
      dataset: `Prime award obligations by city (place of performance), by award type and recipient type, FY${FISCAL_YEAR}. The link opens Award Search; set the same filters to see the figures. Read through the API (POST ${GEOGRAPHY_URL} and ${CATEGORY_URL}recipient/; each request body is in data/raw-manifests/flows.json); sha256 is of the sorted list of every response's URL and sha256 there`,
      url: SEARCH_PAGE,
      coversYear: FISCAL_YEAR,
      retrieved: retrieved(GEOGRAPHY_URL),
      sha256: familyHash(manifest, GEOGRAPHY_URL),
      terms: TERMS,
    },
    {
      id: SOURCE_IDS.census,
      name: "US Census Bureau, Population Estimates Program",
      dataset: "State totals, vintage 2025 (NST-EST2025-ALLDATA), July 1, 2025 estimate",
      url: CENSUS_POPULATION_URL,
      coversYear: FISCAL_YEAR,
      retrieved: census.retrieved,
      sha256: census.sha256,
      terms: TERMS,
    },
  ];
  if (fac) {
    sources.push(
      {
        id: CITY_SOURCE_IDS.profiles,
        name: "USAspending.gov (US Department of the Treasury), Recipient Profiles",
        dataset: `Recipient profiles: each UEI's parent UEI in SAM, and the UEIs registered under a parent, used to find a city government's departments. The link opens the recipient search; search a UEI to see its profile. Read through the API (${RECIPIENT_URL}); sha256 is of the sorted list of every response's URL and sha256 in data/raw-manifests/flows.json`,
        url: RECIPIENT_PAGE,
        coversYear: FISCAL_YEAR,
        retrieved: retrieved(RECIPIENT_URL),
        sha256: familyHash(manifest, RECIPIENT_URL),
        terms: TERMS,
      },
      {
        id: CITY_SOURCE_IDS.fac,
        name: "Federal Audit Clearinghouse (US General Services Administration), single audits",
        dataset: `The UEI and auditee name of each city government's own single audit, as collected in ${FAC_FILE} (each entry links its audit report). The link opens the FAC search; search the UEI to see the audit. sha256 is of that file`,
        url: FAC_SEARCH_PAGE,
        coversYear: FISCAL_YEAR,
        retrieved: fac.retrieved,
        sha256: fac.sha256,
        terms: TERMS,
      },
    );
  }
  sources.push(...trendSources);
  sources.sort((a, b) => a.id.localeCompare(b.id));
  await writeJsonIfChanged(SOURCES_FILE, stampReceipts(sources, SOURCES_FILE));
  mkdirSync(dirname(MANIFEST_FILE), { recursive: true });
  await writeJsonIfChanged(MANIFEST_FILE, sortedManifest(manifest));
}

await main();
