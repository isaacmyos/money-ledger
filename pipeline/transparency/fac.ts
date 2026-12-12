// Federal single audit timeliness (criterion 11) from the Federal Audit Clearinghouse (FAC).
// Usage: npx tsx pipeline/transparency/fac.ts [--offline]
// The FAC API (https://api.fac.gov) is called with the public DEMO_KEY, which allows only a handful
// of requests per hour, so this makes exactly two wide requests and caches both responses under
// data/raw/transparency/ (sha256 in data/raw-manifests/transparency.json). Later runs use the cache.
// Set FAC_API_KEY (a free key from api.data.gov) for higher limits; the default is DEMO_KEY.
// Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 so Node's fetch uses it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { sha256Hex } from "../lib/hash.ts";
import { requestHeaders, facApiKey } from "../lib/useragent.ts";
import { writeJsonIfChanged } from "../lib/json.ts";
import { type Manifest, type RawFileEntry, readManifest, sortedManifest } from "../lib/manifest.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const MANIFEST = join(ROOT, "data/raw-manifests/transparency.json");
const OUT = join(ROOT, "data/transparency/fac-single-audit.json");
const API = "https://api.fac.gov/general";
const YEARS = "in.(2023,2024,2025)";
const SELECT =
  "report_id,auditee_name,auditee_state,auditee_uei,fy_end_date,fac_accepted_date,audit_year,entity_type";

/** Primary-government audit for each state (FIPS, postal code, name, FAC auditee UEI). */
const STATES: [string, string, string, string | null][] = [
  ["01", "AL", "Alabama", "G3BHWLLFFLD4"],
  ["02", "AK", "Alaska", "V51BY26T73M5"],
  ["04", "AZ", "Arizona", "E5ARSPNBRNT7"],
  ["05", "AR", "Arkansas", "KV6CGYPGAQN8"],
  ["06", "CA", "California", "RN15SP9CPJE6"],
  ["08", "CO", "Colorado", "V4FMY71FYXZ6"],
  ["09", "CT", "Connecticut", "DXEZB37UP7Q9"],
  ["10", "DE", "Delaware", "NC8UMSACCLN5"],
  ["11", "DC", "District of Columbia", "SJ9QS4MQKJ17"],
  ["12", "FL", "Florida", "LR3CBBHMAXM5"],
  ["13", "GA", "Georgia", "R96RFDTXEFG9"],
  ["15", "HI", "Hawaii", "HKK5YY1DWYM3"], // filed by the Dept. of Accounting and General Services
  ["16", "ID", "Idaho", "W1N3LFTZ82K4"],
  ["17", "IL", "Illinois", "GQ46SB5L2HK4"],
  ["18", "IN", "Indiana", "LK34C47QFQC5"],
  ["19", "IA", "Iowa", "RYDDMCDJBYM8"],
  ["20", "KS", "Kansas", "DAWZVD5DY466"],
  ["21", "KY", "Kentucky", "VK2DNC86A4Q2"],
  ["22", "LA", "Louisiana", "D3LYFCJXMRS5"],
  ["23", "ME", "Maine", "ZUFJEU4NMK52"],
  ["24", "MD", "Maryland", "EJEEH8S7HW17"],
  ["25", "MA", "Massachusetts", "FXV5JB3EPZ99"],
  ["26", "MI", "Michigan", "LZ4AWL9J6LP4"],
  ["27", "MN", "Minnesota", "PYK7WKBV8DJ5"],
  ["28", "MS", "Mississippi", "KNDBTMFBXDV7"],
  ["29", "MO", "Missouri", "K3LWE6J8CUE6"],
  ["30", "MT", "Montana", "KW2LA3N6EY79"],
  ["31", "NE", "Nebraska", "ZNXUM59GJ8B9"],
  ["32", "NV", "Nevada", "YJ6NQLK19S78"],
  ["33", "NH", "New Hampshire", "NCRMJ9KJ3S58"],
  ["34", "NJ", "New Jersey", "JG4LGB66LJ88"],
  ["35", "NM", "New Mexico", null], // not an entity_type=state row; resolved by name below
  ["36", "NY", "New York", "DKBAJQ45GQS8"],
  ["37", "NC", "North Carolina", "W3ARDFLUVZR3"],
  ["38", "ND", "North Dakota", "KADSKJ11BLH5"],
  ["39", "OH", "Ohio", "PHM7QMAK51R4"],
  ["40", "OK", "Oklahoma", "KVJUFT3L9K14"],
  ["41", "OR", "Oregon", "X5QGNEC5ASH4"],
  ["42", "PA", "Pennsylvania", "TN75GJE1S7G3"],
  ["44", "RI", "Rhode Island", "NSA8T7PLC9K3"],
  ["45", "SC", "South Carolina", "SJQQPFZKKCV1"],
  ["46", "SD", "South Dakota", "PA32TLEZLKH7"],
  ["47", "TN", "Tennessee", "KBJAXWVMDZQ6"],
  ["48", "TX", "Texas", "JCJBPTJXYXH9"],
  ["49", "UT", "Utah", "Z17TDWP12G31"],
  ["50", "VT", "Vermont", "N6NLYNQ42J87"],
  ["51", "VA", "Virginia", "SN41W3MGWGV3"],
  ["53", "WA", "Washington", "GCU8PW8ZDXN8"],
  ["54", "WV", "West Virginia", "JNZ3AKDC5Y94"],
  ["55", "WI", "Wisconsin", "EQL7FFLJRC99"],
  ["56", "WY", "Wyoming", "MMAZGB3ERDF5"],
];

/**
 * Cities: every city of 500,000+ plus each state's largest (data/cities.json did not exist when
 * this was written). [name, state, FAC name search term, regex the auditee name must match].
 */
const CITIES: [string, string, string, RegExp][] = [
  ["Huntsville", "AL", "city of huntsville", /^city of huntsville(, alabama)?$/i],
  ["Anchorage", "AK", "municipality of anchorage", /^municipality of anchorage$/i],
  ["Phoenix", "AZ", "city of phoenix", /^city of phoenix(, arizona)?$/i],
  ["Tucson", "AZ", "city of tucson", /^city of tucson(, arizona)?$/i],
  ["Mesa", "AZ", "city of mesa", /^city of mesa(, arizona)?$/i],
  ["Little Rock", "AR", "city of little rock", /^city of little rock(, arkansas)?$/i],
  ["Los Angeles", "CA", "city of los angeles", /^city of los angeles(, california)?$/i],
  ["San Diego", "CA", "city of san diego", /^city of san diego(, california)?$/i],
  ["San Jose", "CA", "city of san jose", /^city of san jose(, california)?$/i],
  [
    "San Francisco",
    "CA",
    "city and county of san francisco",
    /^city and county of san francisco$/i,
  ],
  ["Fresno", "CA", "city of fresno", /^city of fresno(, california)?$/i],
  ["Sacramento", "CA", "city of sacramento", /^city of sacramento(, california)?$/i],
  ["Denver", "CO", "city and county of denver", /^city and county of denver$/i],
  ["Bridgeport", "CT", "city of bridgeport", /^city of bridgeport(, connecticut)?$/i],
  ["Wilmington", "DE", "city of wilmington", /^city of wilmington(, delaware)?$/i],
  ["Jacksonville", "FL", "city of jacksonville", /^city of jacksonville(, florida)?$/i],
  ["Atlanta", "GA", "city of atlanta", /^city of atlanta(, georgia)?$/i],
  ["Honolulu", "HI", "city and county of honolulu", /^city and county of honolulu$/i],
  ["Boise", "ID", "city of boise", /^city of boise( city)?(, idaho)?$/i],
  ["Chicago", "IL", "city of chicago", /^city of chicago(, illinois)?$/i],
  [
    "Indianapolis",
    "IN",
    "indianapolis",
    /^(consolidated )?city of indianapolis( and marion county)?$/i,
  ],
  ["Des Moines", "IA", "city of des moines", /^city of des moines(, iowa)?$/i],
  ["Wichita", "KS", "city of wichita", /^city of wichita(, kansas)?$/i],
  ["Louisville", "KY", "louisville", /^louisville\/jefferson county metro government$/i],
  ["New Orleans", "LA", "city of new orleans", /^city of new orleans(, louisiana)?$/i],
  ["Portland", "ME", "city of portland", /^city of portland(, maine)?$/i],
  [
    "Baltimore",
    "MD",
    "baltimore",
    /^(the )?(mayor (and|&) city council of baltimore|city of baltimore|baltimore city)(, maryland)?$/i,
  ],
  ["Boston", "MA", "city of boston", /^city of boston(, massachusetts)?$/i],
  ["Detroit", "MI", "city of detroit", /^city of detroit(, michigan)?$/i],
  ["Minneapolis", "MN", "city of minneapolis", /^city of minneapolis(, minnesota)?$/i],
  ["Jackson", "MS", "city of jackson", /^city of jackson(, mississippi)?$/i],
  ["Kansas City", "MO", "city of kansas city", /^city of kansas city(, missouri)?$/i],
  ["Billings", "MT", "city of billings", /^city of billings(, montana)?$/i],
  ["Omaha", "NE", "city of omaha", /^city of omaha(, nebraska)?$/i],
  ["Las Vegas", "NV", "city of las vegas", /^city of las vegas(, nevada)?$/i],
  ["Manchester", "NH", "city of manchester", /^city of manchester(, new hampshire)?$/i],
  ["Newark", "NJ", "city of newark", /^city of newark(, new jersey)?$/i],
  ["Albuquerque", "NM", "city of albuquerque", /^city of albuquerque(, new mexico)?$/i],
  ["New York", "NY", "city of new york", /^(the )?city of new york$/i],
  ["Charlotte", "NC", "city of charlotte", /^city of charlotte(, north carolina)?$/i],
  ["Raleigh", "NC", "city of raleigh", /^city of raleigh(, north carolina)?$/i],
  ["Fargo", "ND", "city of fargo", /^city of fargo(, north dakota)?$/i],
  ["Columbus", "OH", "city of columbus", /^city of columbus(, ohio)?$/i],
  ["Oklahoma City", "OK", "city of oklahoma city", /^(the )?city of oklahoma city(, oklahoma)?$/i],
  ["Portland", "OR", "city of portland", /^city of portland(, oregon)?$/i],
  ["Philadelphia", "PA", "city of philadelphia", /^city of philadelphia(, pennsylvania)?$/i],
  ["Providence", "RI", "city of providence", /^city of providence(, rhode island)?$/i],
  ["Charleston", "SC", "city of charleston", /^city of charleston(, south carolina)?$/i],
  ["Sioux Falls", "SD", "city of sioux falls", /^city of sioux falls(, south dakota)?$/i],
  [
    "Nashville",
    "TN",
    "metropolitan government of nashville",
    /^(the )?metropolitan government of nashville and davidson county(, tennessee)?$/i,
  ],
  ["Memphis", "TN", "city of memphis", /^city of memphis(, tennessee)?$/i],
  ["Houston", "TX", "city of houston", /^city of houston(, texas)?$/i],
  ["San Antonio", "TX", "city of san antonio", /^city of san antonio(, texas)?$/i],
  ["Dallas", "TX", "city of dallas", /^city of dallas(, texas)?$/i],
  ["Fort Worth", "TX", "city of fort worth", /^city of fort worth(, texas)?$/i],
  ["Austin", "TX", "city of austin", /^city of austin(, texas)?$/i],
  ["El Paso", "TX", "city of el paso", /^city of el paso(, texas)?$/i],
  ["Salt Lake City", "UT", "salt lake city", /^salt lake city( corporation)?$/i],
  ["Burlington", "VT", "city of burlington", /^city of burlington(, vermont)?$/i],
  ["Virginia Beach", "VA", "city of virginia beach", /^city of virginia beach(, virginia)?$/i],
  ["Seattle", "WA", "city of seattle", /^city of seattle(, washington)?$/i],
  ["Charleston", "WV", "city of charleston", /^city of charleston(, west virginia)?$/i],
  ["Milwaukee", "WI", "city of milwaukee", /^city of milwaukee(, wisconsin)?$/i],
  ["Cheyenne", "WY", "city of cheyenne", /^city of cheyenne(, wyoming)?$/i],
];

interface Row {
  report_id: string;
  auditee_name: string;
  auditee_state: string;
  auditee_uei: string;
  fy_end_date: string;
  fac_accepted_date: string;
  audit_year: string;
  entity_type: string;
}

interface Result {
  placeKind: "state" | "city";
  fips?: string;
  cityName?: string;
  state?: string;
  auditeeName: string;
  uei: string;
  reportId: string;
  auditYear: number;
  latest: boolean;
  fyEnd: string;
  accepted: string;
  days: number;
  deadline: string;
  onTime: boolean;
  url: string;
}

const today = new Date().toISOString().slice(0, 10);
const offline = process.argv.includes("--offline");
const manifest: Manifest = readManifest(MANIFEST, "transparency");

async function cached(url: string, relPath: string, label: string): Promise<Row[]> {
  const abs = join(ROOT, relPath);
  const known = manifest.entries.find((e) => e.url === url);
  if (known && existsSync(abs)) {
    const body = readFileSync(abs);
    if (sha256Hex(body) === known.sha256) return JSON.parse(body.toString("utf8")) as Row[];
  }
  if (!known && existsSync(abs) && sha256Hex(readFileSync(abs)) !== "") {
    // A response saved by hand from this exact URL (curl with the same header) is adopted.
    const body = readFileSync(abs);
    manifest.entries.push({
      url,
      label,
      path: relPath,
      retrieved: today,
      sha256: sha256Hex(body),
      bytes: body.length,
    });
    return JSON.parse(body.toString("utf8")) as Row[];
  }
  if (offline) throw new Error(`Offline and no verified cached copy of ${url}`);
  const response = await fetch(url, {
    headers: requestHeaders({ "X-Api-Key": facApiKey() }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  const body = Buffer.from(await response.arrayBuffer());
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, body);
  const entry: RawFileEntry = {
    url,
    label,
    path: relPath,
    retrieved: known?.sha256 === sha256Hex(body) ? known.retrieved : today,
    sha256: sha256Hex(body),
    bytes: body.length,
  };
  if (known) manifest.entries.splice(manifest.entries.indexOf(known), 1, entry);
  else manifest.entries.push(entry);
  return JSON.parse(body.toString("utf8")) as Row[];
}

const days = (a: string, b: string): number =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Nine months after the fiscal year end; a year end on a month's last day gives the last day. */
function deadline(fyEnd: string): string {
  const [y, m, d] = fyEnd.split("-").map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const target = new Date(Date.UTC(y, m - 1 + 9, 1));
  const targetLast = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(d === lastOfMonth ? targetLast : Math.min(d, targetLast));
  return target.toISOString().slice(0, 10);
}

function summarize(rows: Row[], ueis: string[], base: Partial<Result>): Result[] {
  const byYear = new Map<number, Row>();
  for (const r of rows.filter((x) => ueis.includes(x.auditee_uei))) {
    const year = Number(r.audit_year);
    const prior = byYear.get(year);
    // A resubmitted audit gets a new report; the earliest acceptance shows when it was first filed.
    if (!prior || r.fac_accepted_date < prior.fac_accepted_date) byYear.set(year, r);
  }
  const years = [...byYear.keys()].sort((a, b) => b - a).slice(0, 2);
  return years.map((year, i) => {
    const r = byYear.get(year)!;
    const due = deadline(r.fy_end_date);
    return {
      ...base,
      auditeeName: r.auditee_name,
      uei: r.auditee_uei,
      reportId: r.report_id,
      auditYear: year,
      latest: i === 0,
      fyEnd: r.fy_end_date,
      accepted: r.fac_accepted_date,
      days: days(r.fy_end_date, r.fac_accepted_date),
      deadline: due,
      onTime: r.fac_accepted_date <= due,
      url: `https://app.fac.gov/dissemination/summary/${r.report_id}`,
    } as Result;
  });
}

async function main(): Promise<void> {
  // Request 1: every audit of a state-type auditee, to confirm each primary government's UEI.
  const url1 = `${API}?audit_year=${YEARS}&entity_type=eq.state&select=${SELECT},auditee_ein,is_public&limit=20000`;
  const stateRows = await cached(
    url1,
    "data/raw/transparency/fac-general-entity-state-2023-2025.json",
    "FAC general: state-type auditees, audit years 2023-2025",
  );

  // Request 2: the primary governments by UEI, plus name matches for New Mexico and the cities.
  const ueis = STATES.map((s) => s[3]).filter((u): u is string => u !== null);
  const terms = ["state of new mexico", ...CITIES.map((c) => c[2])];
  const or = `or=(auditee_uei.in.(${ueis.join(",")}),${terms.map((t) => `auditee_name.ilike.*${t.replace(/ /g, "%20")}*`).join(",")})`;
  const url2 = `${API}?audit_year=${YEARS}&${or}&select=${SELECT}&limit=20000`;
  const rows = await cached(
    url2,
    "data/raw/transparency/fac-general-primary-governments-2023-2025.json",
    "FAC general: state UEIs and city name matches, audit years 2023-2025",
  );

  const results: Result[] = [];
  const problems: string[] = [];
  for (const [fips, abbr, name, knownUei] of STATES) {
    let uei = knownUei;
    if (!uei) {
      const hit = rows.find(
        (r) => r.auditee_state === abbr && /^state of new mexico$/i.test(r.auditee_name.trim()),
      );
      uei = hit?.auditee_uei ?? null;
    }
    if (!uei) {
      problems.push(`${name}: no primary-government audit found`);
      continue;
    }
    if (knownUei && !stateRows.some((r) => r.auditee_uei === uei))
      problems.push(`${name}: ${uei} not a state-type auditee`);
    const out = summarize(rows, [uei], { placeKind: "state", fips });
    if (out.length === 0) problems.push(`${name}: no rows for ${uei}`);
    results.push(...out);
  }
  for (const [cityName, state, , pattern] of CITIES) {
    const matches = rows.filter(
      (r) => r.auditee_state === state && pattern.test(r.auditee_name.trim()),
    );
    const ueis2 = [...new Set(matches.map((r) => r.auditee_uei))];
    // A city can change UEI between years (Albuquerque did in 2025); every match has the same name.
    if (ueis2.length === 0) {
      problems.push(`${cityName}, ${state}: no matching auditee`);
      continue;
    }
    results.push(...summarize(rows, ueis2, { placeKind: "city", cityName, state }));
  }

  await writeJsonIfChanged(OUT, {
    note: "Federal Audit Clearinghouse single audits of each primary government. days = fac_accepted_date minus fy_end_date; onTime = accepted by the last day of the ninth month after the fiscal year end. Where an audit was resubmitted, the earliest acceptance is used.",
    source: "https://api.fac.gov/general",
    retrieved: today,
    entries: results.map((r) => ({
      ...r,
      reportId: undefined,
      nextAuditOverdueNotFiled:
        r.latest && deadline(`${Number(r.fyEnd.slice(0, 4)) + 1}${r.fyEnd.slice(4)}`) < today,
    })),
    unresolved: problems,
  });
  mkdirSync(dirname(MANIFEST), { recursive: true });
  await writeJsonIfChanged(MANIFEST, sortedManifest(manifest));
  for (const p of problems) console.log("PROBLEM:", p);
  console.log(`wrote ${results.length} entries`);
}

await main();
