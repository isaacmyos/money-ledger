// Writes data/gaps.json's payroll entries (dataset "payroll") from data/inventory/*.json: one for
// every place whose inventory `payroll` item is blocked and that has no data/payroll file. The
// inventory's `blockedReason` is a working note; each entry here says the same for readers, in the
// words of schema/gaps.ts (no tools, vendors or robots.txt), with the official page to look at.
//
// Most cities with nothing published share one sentence, built from the template below. Every
// other place's sentence is written by hand in READER, checked against its inventory notes. The
// run stops if a blocked place has no sentence, or a sentence has no blocked place, so a newly
// blocked payroll item (or a newly built one) can't drift from the file.
//
//   npx tsx pipeline/payroll/gaps.ts          # rewrite the payroll entries
//   npx tsx pipeline/payroll/gaps.ts --check  # fail if data/gaps.json is out of step, or if
//                                             # payrollDrift() finds any disagreement
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import prettier from "prettier";
import { validateGapsFile, type Gap, type GapReason } from "../../schema/gaps.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const INVENTORY = join(ROOT, "data", "inventory");
const GAPS = join(ROOT, "data", "gaps.json");

interface PayrollItem {
  exists?: string;
  url?: string;
  blocked?: boolean;
  blockedReason?: string;
  checked?: string;
}

type Hand = [reason: GapReason, text: string, links: [label: string, url: string][]];

/** The inventory's note for a city where nothing was found to read. */
const NOTHING_FOUND =
  /^Not published: no employee payroll or salary data was found on the city's sites or open data portal/;

/**
 * Cities with nothing published: the name in a sentence (with its state where another city
 * shares it) and the official page's label, from the inventory's `url`.
 */
const TEMPLATE: Record<string, { name: string; label: string }> = {
  "0137000": { name: "Huntsville", label: "City of Huntsville" },
  "0477000": { name: "Tucson", label: "Tucson open data portal" },
  "0541000": { name: "Little Rock", label: "City of Little Rock" },
  "0627000": { name: "Fresno", label: "Fresno open data portal" },
  "0666000": { name: "San Diego", label: "San Diego open data portal" },
  "0820000": { name: "Denver", label: "Denver open data portal" },
  "0908000": { name: "Bridgeport", label: "City of Bridgeport" },
  "1235000": { name: "Jacksonville", label: "City of Jacksonville" },
  "1517000": { name: "Honolulu", label: "Honolulu open data portal" },
  "1608830": { name: "Boise", label: "Boise Open Book" },
  "1921000": { name: "Des Moines", label: "City of Des Moines" },
  "2255000": { name: "New Orleans", label: "New Orleans open data portal" },
  "2360545": { name: "Portland, Maine,", label: "City of Portland, Maine" },
  "2743000": { name: "Minneapolis", label: "Minneapolis open data portal" },
  "2836000": { name: "Jackson, Mississippi,", label: "City of Jackson, Mississippi" },
  "3006550": { name: "Billings", label: "Billings compensation and payroll" },
  "3345140": { name: "Manchester, New Hampshire,", label: "Manchester payroll" },
  "3755000": { name: "Raleigh", label: "Raleigh open data portal" },
  "3825700": { name: "Fargo", label: "Fargo open data portal" },
  "4055000": { name: "Oklahoma City", label: "Oklahoma City claims and payroll" },
  "4513330": { name: "Charleston, South Carolina,", label: "City of Charleston, South Carolina" },
  "4659020": { name: "Sioux Falls", label: "City of Sioux Falls" },
  "4824000": { name: "El Paso", label: "City of El Paso" },
  "5414600": {
    name: "Charleston, West Virginia,",
    label: "Charleston, West Virginia transparency site",
  },
  "5613900": { name: "Cheyenne", label: "City of Cheyenne" },
};

const templateText = (name: string): string =>
  `${name} doesn't appear to publish its employees' pay: no payroll or salary file was found on its website or open data portal.`;

/** Every other blocked place, by hand from its inventory notes. */
const READER: Record<string, Hand> = {
  "01": [
    "not_published",
    "Alabama doesn't publish its employees' pay: Open Alabama no longer has a payroll page, and no salary file or report was found.",
    [["Open Alabama", "https://open.alabama.gov/"]],
  ],
  "02": [
    "rules_disallow",
    "Alaska publishes only totals of its employees and payroll by department, and the open data site that holds them has rules for automated tools that don't allow collecting anything from it.",
    [["Alaska open data portal", "https://stateofalaska.data.socrata.com/"]],
  ],
  "0203000": [
    "rules_disallow",
    "No payroll file for Anchorage was found on the Municipality's open data portal, and its website, payroll page included, has rules for automated tools that don't allow reading it.",
    [["Anchorage open data portal", "https://data-muniofanchorage.opendata.arcgis.com"]],
  ],
  "04": [
    "not_published",
    "Arizona doesn't publish its employees' pay: its human resources website has only pay ranges and workforce reports, and the state's open data catalog has no payroll dataset.",
    [
      [
        "Arizona classification and compensation",
        "https://hr.az.gov/classification-and-compensation",
      ],
    ],
  ],
  "05": [
    "blocks_automated",
    "Arkansas publishes employee pay on its transparency website, but the site doesn't allow automated collection of its payroll downloads.",
    [
      [
        "Transparency Arkansas: employee compensation",
        "https://transparency.arkansas.gov/employee_compensation.php?tab=byagency",
      ],
    ],
  ],
  "06": [
    "rules_disallow",
    "California's State Controller publishes pay for state, county and city employees, but its pay website has rules for automated tools that don't allow collecting it.",
    [["Government Compensation in California", "https://publicpay.ca.gov/"]],
  ],
  "08": [
    "not_published",
    "Colorado doesn't publish a payroll or roster for its state workforce: the only payroll file on its open data portal is the Department of Transportation's (about 3,800 people, some 3 percent of the state government's employees), and its transparency website covers revenue and spending, not pay.",
    [
      ["CDOT Payroll Expenditures", "https://data.colorado.gov/d/rkmy-yymq"],
      [
        "Transparency Online Project (TOPS)",
        "https://data.colorado.gov/stories/s/Transparency-Online-Project-TOPS-State-Government-/fjyf-bdat/",
      ],
    ],
  ],
  "0668000": [
    "not_published",
    "San Jose publishes only the pay ranges of its job classifications, not what employees are paid, and the City's website doesn't allow automated collection, so its own pay pages couldn't be checked.",
    [
      [
        "San Jose employee compensation plan",
        "https://data.sanjoseca.gov/dataset/employee-compensation-plan",
      ],
    ],
  ],
  "1077580": [
    "blocks_automated",
    "Wilmington's website doesn't allow automated collection, and no payroll file for the city was found on Delaware's open data portal.",
    [["City of Wilmington", "https://www.wilmingtonde.gov/"]],
  ],
  "12": [
    "rules_disallow",
    "Florida publishes a weekly state payroll file, but the site that holds it has rules for automated tools that don't allow collecting it, and Transparency Florida doesn't allow automated collection either.",
    [
      [
        "Florida Has a Right to Know: state payroll",
        "https://www.floridahasarighttoknow.myflorida.com/search_state_payroll",
      ],
    ],
  ],
  "13": [
    "terms_required",
    "Georgia's salaries can be searched on Open Georgia only after accepting its disclaimer, and this site hasn't accepted it.",
    [["Open Georgia", "https://open.ga.gov/openga/stHome/acceptDisclaimer"]],
  ],
  "1304000": [
    "blocks_automated",
    "Atlanta's website doesn't allow automated collection, and no payroll file for the city was found elsewhere.",
    [["City of Atlanta", "https://www.atlantaga.gov/"]],
  ],
  "15": [
    "not_published",
    "Hawaii doesn't publish its employees' pay: only salary schedules by bargaining unit, as PDF files.",
    [
      [
        "Hawaii salary schedules",
        "https://dhrd.hawaii.gov/state-hr-professionals/class-and-comp/salary-schedules/",
      ],
    ],
  ],
  "16": [
    "search_only",
    "Idaho's pay rates for state employees can only be viewed in an interactive report on Transparent Idaho; there is no file to download.",
    [["Transparent Idaho", "https://transparent.idaho.gov/state"]],
  ],
  "18": [
    "search_only",
    "Indiana's state salaries can only be searched one agency or name at a time; there is no file to download.",
    [
      [
        "Indiana state employee salaries",
        "https://www.in.gov/itp/state-employees/employee-salaries",
      ],
    ],
  ],
  "1836000": [
    "search_only",
    "Indianapolis has no payroll file of its own. Indiana Gateway publishes local employee pay, but only one report at a time through a form, with no file to download.",
    [
      [
        "Indiana Gateway employee compensation report",
        "https://gateway.ifionline.org/report_builder/Default3a.aspx?rptType=employComp&rpt=EmployComp&rptName=Employee%20Compensation",
      ],
    ],
  ],
  "19": [
    "rules_disallow",
    "Iowa's salary book is on the state's open data portal, which has rules for automated tools that don't allow collecting it, so it can only be viewed there by a person.",
    [["State of Iowa salary book", "https://data.iowa.gov/catalog/lookerartifact/27"]],
  ],
  "20": [
    "rules_disallow",
    "Kansas publishes state pay on KanView, whose rules for automated tools don't allow collecting anything from it.",
    [["KanView pay rates", "https://kanview.ks.gov/PayRates/PayRates_Job.aspx"]],
  ],
  "2079000": [
    "blocks_automated",
    "Wichita's website doesn't allow automated collection, and no payroll file for the city was found on its open data site.",
    [["City of Wichita", "https://www.wichita.gov/"]],
  ],
  "21": [
    "search_only",
    "Kentucky's state salaries can only be searched, with each search's export capped; there is no file of every employee.",
    [
      [
        "Kentucky salary search",
        "https://transparency.ky.gov/search/Pages/SalarySearch.aspx#/salary",
      ],
    ],
  ],
  "22": [
    "rules_disallow",
    "Louisiana Checkbook has rules for automated tools that don't allow collecting its state employees section, so state pay can only be viewed there by a person.",
    [["Louisiana Checkbook: state employees", "https://checkbook.la.gov/stateEmployees/index.cfm"]],
  ],
  "23": [
    "blocks_automated",
    "Maine publishes a yearly file of state employee pay, but the state's website doesn't allow automated collection.",
    [["Maine State Controller data share", "https://www.maine.gov/osc/administration/data-share"]],
  ],
  "26": [
    "not_published",
    "Michigan doesn't publish its employees' pay: only the pay ranges of its civil service classifications.",
    [
      [
        "Michigan civil service job specifications",
        "https://mcsc.state.mi.us/MCSCJobSpecifications/JobSpecMain.aspx",
      ],
    ],
  ],
  "2622000": [
    "not_published",
    "Detroit doesn't publish its employees' pay: its open data portal has only a 2019 list of the salaries of 86 mayoral appointees.",
    [["Detroit open data portal", "https://data.detroitmi.gov"]],
  ],
  "28": [
    "blocks_automated",
    "Mississippi's transparency website publishes state salary statistics, but it doesn't allow automated collection.",
    [
      [
        "Transparency Mississippi: salary statistics",
        "https://www.transparency.ms.gov/workforce/salaryStatistics.aspx",
      ],
    ],
  ],
  "30": [
    "search_only",
    "Montana's state employee data can only be viewed in an interactive dashboard; there is no file to download.",
    [
      [
        "Montana state employee data",
        "https://tableau-ext.mt.gov/t/DOA/views/SABHRSStateEmployeeData/EmployeeDataDashboard",
      ],
    ],
  ],
  "31": [
    "not_published",
    "Nebraska doesn't publish its employees' pay: only the pay ranges of its job classifications.",
    [["Nebraska pay plan", "https://das.nebraska.gov/personnel/classcomp/payplan.html"]],
  ],
  "3137000": [
    "blocks_automated",
    "Omaha's website doesn't allow automated collection, and the city has no open data portal with a payroll file.",
    [["City of Omaha", "https://www.cityofomaha.org/"]],
  ],
  "32": [
    "not_published",
    "Nevada doesn't publish its employees' pay: only pay grade schedules and a workforce report. The salary site that lists Nevada's employees is privately run, not the State's.",
    [
      [
        "Nevada compensation schedules",
        "https://hr.nv.gov/Sections/Compensation/Compensation_Schedules/",
      ],
    ],
  ],
  "33": [
    "blocks_automated",
    "New Hampshire publishes a state employee pay search, but its website doesn't allow automated collection.",
    [["New Hampshire state employee pay search", "https://business.nh.gov/paytransparency/"]],
  ],
  "3451000": [
    "needs_login",
    "Newark's data hub shows its listings only after signing in, and the City's website doesn't allow automated collection.",
    [["Newark data hub", "https://data.newarknj.gov"]],
  ],
  "3502000": [
    "rules_disallow",
    "Albuquerque publishes only its 250 highest earners each year, not its full payroll, and its open data site has rules for automated tools that don't allow collecting even that.",
    [["Albuquerque top 250 earners", "https://data.cabq.gov/government/top250/"]],
  ],
  "37": [
    "not_published",
    "North Carolina doesn't publish a file of its employees' pay: only pay plans and a yearly compensation report.",
    [
      [
        "North Carolina state compensation",
        "https://oshr.nc.gov/state-employee-resources/classification-compensation/compensation",
      ],
    ],
  ],
  "38": [
    "search_only",
    "North Dakota's employee pay can only be viewed in an interactive dashboard; there is no file to download.",
    [
      [
        "North Dakota employee compensation dashboard",
        "https://www.omb.nd.gov/financial-transparency/dashboards/employee-compensation-dashboard",
      ],
    ],
  ],
  "39": [
    "blocks_automated",
    "Ohio's checkbook website, which shows state salaries, doesn't allow automated collection, and no other official payroll file was found.",
    [["Ohio Checkbook: state salaries", "https://checkbook.ohio.gov/Salaries/State.aspx"]],
  ],
  "3918000": [
    "rules_disallow",
    "The Columbus City Auditor's transparency website has rules for automated tools that don't allow collecting anything from it, and no other payroll file for the city was found.",
    [["Columbus City Auditor", "https://www.columbusauditor.org"]],
  ],
  "4159000": [
    "blocks_automated",
    "Portland, Oregon, has no payroll file on its open data site, and the city's website doesn't allow automated collection.",
    [["City of Portland, Oregon", "https://www.portland.gov/"]],
  ],
  "42": [
    "search_only",
    "Pennsylvania's state salaries can only be searched on PennWATCH, one search at a time, with no file to download.",
    [["PennWATCH employee salaries", "https://pennwatch.pa.gov/Employees/Salaries"]],
  ],
  "44": [
    "rules_disallow",
    "Rhode Island's transparency portal has rules for automated tools that don't allow collecting anything from it, its payroll included.",
    [["Rhode Island transparency portal: payroll", "https://transparency.ri.gov/payroll/"]],
  ],
  "4459000": [
    "not_published",
    "Providence doesn't publish its employees' pay: its open data portal has only salary ranges from 2013 to 2015.",
    [["Providence open data portal", "https://data.providenceri.gov/"]],
  ],
  "45": [
    "search_only",
    "South Carolina's state salaries can only be searched one query at a time; there is no file to download.",
    [["South Carolina state salaries", "https://www.admin.sc.gov/transparency/state-salaries"]],
  ],
  "46": [
    "rules_disallow",
    "South Dakota's open government website has rules for automated tools that don't allow collecting anything from it, its salaries included.",
    [["Open SD: executive branch salaries", "https://open.sd.gov/executive_salaries.aspx"]],
  ],
  "47": [
    "search_only",
    "Tennessee's state salaries can only be searched through a form; there is no file to download.",
    [["Tennessee state salary search", "https://salary.app.tn.gov/salary/"]],
  ],
  "4819000": [
    "incomplete",
    "Dallas publishes only citywide payroll totals for each pay period, with no departments or job titles, and no year is complete: every year from 2016 to 2019 is missing pay periods, and nothing has been added since October 2019.",
    [["City of Dallas Payroll Registry", "https://www.dallasopendata.com/d/qrgv-mijx"]],
  ],
  "4827000": [
    "search_only",
    "Fort Worth publishes only employment statistics, in an interactive dashboard, with no pay file to download.",
    [["Fort Worth open data portal", "https://data.fortworthtexas.gov"]],
  ],
  "4865000": [
    "rules_disallow",
    "San Antonio's website has rules for automated tools that don't allow collecting anything from it, the city's open data portal doesn't allow automated collection either, and no payroll file was found.",
    [["San Antonio open data portal", "https://data.sanantonio.gov"]],
  ],
  "5010675": [
    "not_published",
    "Burlington doesn't publish its employees' pay: only a 2023 page on its workforce's demographics.",
    [["Burlington open data portal", "https://data.burlingtonvt.gov"]],
  ],
  "51": [
    "search_only",
    "Virginia's state salaries on Data Point load one query at a time; there is no file to download.",
    [["Data Point: salaries", "https://www.datapoint.apa.virginia.gov/salaries.php"]],
  ],
  "54": [
    "search_only",
    "West Virginia's employee compensation can only be viewed in an interactive report; there is no file to download.",
    [
      [
        "West Virginia total compensation",
        "https://stories.opengov.com/westvirginia/a3f1a82b-80a0-4ecf-8962-5bc43a9f7d6e/published/AiYMFCo5g",
      ],
    ],
  ],
  "55": [
    "rules_disallow",
    "Wisconsin's OpenBook website has rules for automated tools that don't allow collecting anything from it, its payroll data included.",
    [["OpenBook Wisconsin: payroll", "https://openbook.wi.gov/PayrollData.aspx"]],
  ],
  "56": [
    "not_published",
    "Wyoming publishes only the statewide average and median pay for each job classification, one file a month, with no breakdown by agency; its salary spending by agency can only be searched on WyOpen, one query at a time.",
    [
      [
        "Wyoming pay tables and salary averages",
        "https://ai.wyo.gov/divisions/human-resources/consultative-services/compensation/pay-tables-salary-averages",
      ],
      ["WyOpen: search", "https://www.wyopen.gov/search"],
    ],
  ],
  "5553000": [
    "blocks_automated",
    "Milwaukee publishes a city employee salary file for each year on its open data portal, but the portal doesn't allow automated collection.",
    [
      [
        "Milwaukee city employee salary data",
        "https://data.milwaukee.gov/dataset/city-employee-salary-data",
      ],
    ],
  ],
};

/** The payroll entries the inventory calls for, in place order. */
export function payrollGaps(): Gap[] {
  const out: Gap[] = [];
  const used = new Set<string>();
  const problems: string[] = [];
  for (const name of readdirSync(INVENTORY)
    .filter((n) => /^\d+\.json$/.test(n))
    .sort()) {
    const id = name.replace(/\.json$/, "");
    const inv = JSON.parse(readFileSync(join(INVENTORY, name), "utf8")) as {
      items: Record<string, PayrollItem | undefined>;
    };
    const item = inv.items["payroll"];
    if (item?.blocked !== true) continue;
    if (existsSync(join(ROOT, "data", "payroll", `${id}.json`))) continue;
    const checked = item.checked ?? "";
    const t = TEMPLATE[id];
    const hand = READER[id];
    if (t !== undefined && NOTHING_FOUND.test(item.blockedReason ?? "")) {
      used.add(id);
      out.push({
        placeId: id,
        dataset: "payroll",
        reason: "not_published",
        text: templateText(t.name),
        links: item.url === undefined ? [] : [{ label: t.label, url: item.url }],
        checked,
      });
    } else if (hand !== undefined) {
      used.add(id);
      const [reason, text, links] = hand;
      out.push({
        placeId: id,
        dataset: "payroll",
        reason,
        text,
        links: links.map(([label, url]) => ({ label, url })),
        checked,
      });
    } else {
      problems.push(`${id}: blocked payroll item with no reader sentence (${item.blockedReason})`);
    }
  }
  for (const id of [...Object.keys(TEMPLATE), ...Object.keys(READER)])
    if (!used.has(id))
      problems.push(`${id}: a reader sentence for a place that isn't blocked or now has a file`);
  if (problems.length > 0) throw new Error(`payroll gaps:\n  ${problems.join("\n  ")}`);
  return out;
}

const ABOUT =
  "Why a place has no checkbook (Agencies & payees), no budget (Budget) or no payroll file (Workforce) on the site, in words for readers, with the official pages where anyone can look. Written from data/inventory/*.json (blockedReason), docs/agents/checkbook-triage-states.md, docs/checkbooks-requests.md and docs/budgets-requests.md; the payroll entries are written by pipeline/payroll/gaps.ts. Validated by schema/gaps.ts. A place with neither data nor an entry here hasn't been tried yet, and its tab says so.";

const TRIAGE = join(ROOT, "docs", "agents", "payroll-triage.md");

/**
 * Where data/payroll, data/gaps.json, the inventory's payroll items and the triage table
 * (docs/agents/payroll-triage.md) disagree. Triage is complete, so every inventory place is
 * built (a data/payroll file; inventory verdict "buildable", not blocked; triage "yes...") or a
 * gap (a payroll entry in data/gaps.json; inventory blocked, verdict "blocked"; triage "no"),
 * never both and never neither.
 */
export function payrollDrift(): string[] {
  const problems: string[] = [];
  const gaps = new Set(
    validateGapsFile(JSON.parse(readFileSync(GAPS, "utf8")))
      .gaps.filter((g) => g.dataset === "payroll")
      .map((g) => g.placeId),
  );
  const triage = new Map<string, string>();
  for (const line of readFileSync(TRIAGE, "utf8").split("\n")) {
    const cells = /^\| (\d+) \|/.test(line) ? line.split(" | ") : null;
    if (cells !== null) triage.set(cells[0]!.slice(2), (cells[5] ?? "").trim());
  }
  const ids = readdirSync(INVENTORY)
    .filter((n) => /^\d+\.json$/.test(n))
    .map((n) => n.replace(/\.json$/, ""));
  for (const id of ids) {
    const inv = JSON.parse(readFileSync(join(INVENTORY, `${id}.json`), "utf8")) as {
      items: Record<string, (PayrollItem & { verdict?: string }) | undefined>;
    };
    const item = inv.items["payroll"];
    const built = existsSync(join(ROOT, "data", "payroll", `${id}.json`));
    const gap = gaps.has(id);
    const verdict = triage.get(id);
    if (item === undefined) problems.push(`${id}: no payroll item in data/inventory`);
    if (verdict === undefined) problems.push(`${id}: no row in docs/agents/payroll-triage.md`);
    if (built && gap) problems.push(`${id}: both a payroll file and a payroll gap`);
    if (!built && !gap) problems.push(`${id}: neither a payroll file nor a payroll gap`);
    if (built) {
      if (item?.verdict !== "buildable" || item.blocked === true)
        problems.push(
          `${id}: built, but the inventory reads ${item?.verdict}${item?.blocked === true ? ", blocked" : ""}`,
        );
      if (verdict !== undefined && !/^yes\b/.test(verdict))
        problems.push(`${id}: built, but its triage row reads "${verdict}"`);
    }
    if (gap) {
      if (item?.verdict !== "blocked" || item.blocked !== true)
        problems.push(
          `${id}: a gap, but the inventory reads ${item?.verdict}${item?.blocked === true ? ", blocked" : ""}`,
        );
      if (verdict !== undefined && verdict !== "no")
        problems.push(`${id}: a gap, but its triage row reads "${verdict}"`);
    }
  }
  for (const id of triage.keys())
    if (!ids.includes(id)) problems.push(`${id}: a triage row with no inventory file`);
  return problems;
}

async function main(): Promise<void> {
  const current = validateGapsFile(JSON.parse(readFileSync(GAPS, "utf8")));
  const next = validateGapsFile({
    about: ABOUT,
    gaps: [...current.gaps.filter((g) => g.dataset !== "payroll"), ...payrollGaps()],
  });
  const text = await prettier.format(JSON.stringify(next, null, 2), {
    parser: "json",
    filepath: GAPS,
  });
  if (process.argv.includes("--check")) {
    let ok = true;
    if (text !== readFileSync(GAPS, "utf8")) {
      console.error("data/gaps.json is out of step: run npx tsx pipeline/payroll/gaps.ts");
      ok = false;
    }
    for (const d of payrollDrift()) {
      console.error(d);
      ok = false;
    }
    if (!ok) process.exit(1);
    return;
  }
  writeFileSync(GAPS, text);
  console.log(
    `data/gaps.json: ${next.gaps.filter((g) => g.dataset === "payroll").length} payroll entries`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
