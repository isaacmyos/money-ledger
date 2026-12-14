// Manchester's category rules. The lists carry no account code: each row has a Description, which
// is the account's name for most rows ("Electricity", "Construction Contracts", "Debt Service")
// and the name of a project for many capital rows ("Cohas Brook Interceptor", "WWTP Solids Train
// Upgrade"). Rules match that text, the paying department (`agency`), the vendor (`program`) and
// what the vendor is (`payeeType`: "city" for the City's own departments, funds, school district
// and transit authority; "person"; "government"; "organization"; "unknown"). The first rule that
// matches wins; order runs from specific to general, with a last rule by department for the
// project names of the capital-heavy departments. Checked by hand against the largest
// descriptions of every year (run.ts --rules prints dollars by rule and description).
import type { CategoryRule } from "../lib/category-map.ts";

const CAPITAL_DEPARTMENTS =
  /^(Environmental Protection Division|Waterworks|Highway Department|Aviation|Facilities Division|Parks, Recreation & Cemeteries|Fire Department|Parking Department)$/;
const GRANT_DEPARTMENTS =
  /^(Planning & Community Development|Health Department|Mayor\/Budget Office|Department of Housing Stability)$/;

export const MAN_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "man-city-unit",
    category: "transfers_within_government",
    when: { payeeType: /^city$/ },
    note: "Paid to one of the City's own departments, funds, its school district or its transit authority (inspections, repairs, permits, police details, the transit subsidy), which spends it again.",
  },
  {
    id: "man-debt",
    category: "debt_payments",
    when: {
      name: /debt|maturing|\bbonds?\b|principal|principle|interest on|^coi\b/i,
    },
    note: "Bond and loan principal and interest (The Depository Trust Company, the State's revolving loan funds, banks), and bond issuance costs.",
  },
  {
    id: "man-pensions",
    category: "pensions",
    when: { name: /retire|pension/i },
  },
  {
    id: "man-insurance",
    category: "insurance_and_claims",
    when: {
      name: /insurance|worker'?s'? comp|workmen'?s comp|workers comp|unemployment|injury fund/i,
    },
    note: "Property, liability, vehicle and general insurance, workers' compensation and unemployment claims and their administrators.",
  },
  {
    id: "man-homeless-health",
    category: "medical_care",
    when: { name: /homeless health care/i },
    note: "The Health Department's Healthcare for the Homeless program, run by a hospital.",
  },
  {
    id: "man-welfare",
    category: "aid_to_individuals",
    when: { agency: /^Welfare Department$/ },
    note: "General assistance the Welfare Department pays for residents: rent, motel and shelter stays, burials.",
  },
  {
    id: "man-taxes",
    category: "other",
    when: { name: /^(taxes|property taxes|taxes - property)$/i },
    note: "Property taxes the airport and the water works pay to the towns where their land lies.",
  },
  {
    id: "man-other-records",
    category: "other",
    when: {
      name: /refund|revenues collected in advance|reimburse city|gaap|ordinance viol|relocation payment/i,
    },
    note: "Refunds, revenue returned and accounting entries.",
  },
  {
    id: "man-regional-government",
    category: "aid_to_local_governments",
    when: {
      name: /so\. nh planning|grant administrator for towns|pass through grant/i,
      payeeType: /^government$/,
    },
    note: "Dues to the regional planning commission and grants passed on to other governments.",
  },
  {
    id: "man-grants-people",
    category: "aid_to_individuals",
    when: {
      name: /civic contributions|grant|central business district|other project costs/i,
      agency:
        /^(Civic Contributions|Spec Assessment Central Bus\. Dist\.|Non-City Programs|Planning & Community Development|Health Department|Mayor\/Budget Office|Department of Housing Stability|Police Department)$/,
      payeeType: /^person$/,
    },
  },
  {
    id: "man-grants-local-governments",
    category: "aid_to_local_governments",
    when: {
      name: /civic contributions|grant|other project costs/i,
      agency: GRANT_DEPARTMENTS,
      payeeType: /^government$/,
    },
  },
  {
    id: "man-grants",
    category: "grants_to_organizations",
    when: {
      name: /civic contributions|grant|central business district|so\. nh planning|independence day|summer concerts|brownfields/i,
    },
    note: "Civic contributions, grants passed through to nonprofits, and the downtown special assessment paid to the downtown business association.",
  },
  {
    id: "man-grant-programs",
    category: "grants_to_organizations",
    when: { name: /other project costs/i, agency: GRANT_DEPARTMENTS },
    note: "Project costs of the departments that run federal and state grant programs (community development, housing, public health, the American Rescue Plan): paid mostly to nonprofits that carry out the programs.",
  },
  {
    id: "man-project-services",
    category: "contractors_and_it",
    when: {
      name: /other project costs/i,
      agency:
        /^(Information Systems|Board of Assessors|Manchester Economic Develop Office|Police Department|City Clerk's Office|Finance Department)$/,
    },
    note: "Project costs of the office departments: software and systems, the revaluation, economic development marketing, elections and police programs.",
  },
  {
    id: "man-land",
    category: "construction",
    when: { name: /easement|land/i },
  },
  {
    id: "man-utilities",
    category: "agency_operations",
    when: {
      name: /electric|\bpower\b|natural gas|gas heat|\boil\b|fuel|propane|locations|street lighting|garage and lots|utility|telephone|phone|sewer & water|irrigation meters/i,
    },
    note: "Electricity, natural gas, heating and vehicle fuel, telephone and street lighting.",
  },
  {
    id: "man-professional",
    category: "contractors_and_it",
    when: {
      name: /design|engineer|consult|legal|leagal|audit|^planning$|analytical|testing|inspection|photography|construction administration|cons adm|- admin|professional services|management services|software|data processing|computer|pc support|chargeback|technical support|financial statement|assessment$|appraisal|asset management system|gis|kronos/i,
    },
    note: "Engineering, design, consulting, legal, audit, testing and IT services and software.",
  },
  {
    id: "man-special-projects",
    category: "agency_operations",
    when: { name: /^special projects$/i },
    note: "Departments' special projects accounts: air service incentives paid to airlines, police equipment and programs, facilities and finance projects that are not construction.",
  },
  {
    id: "man-construction",
    category: "construction",
    when: {
      name: /construct|cip|project|upgrade|replacement|sludge pump|flood damage|renovation|rehab|paving|asphalt|interceptor|separation|\bcso\b|cmom|tunnel|pump station|clarifier|aeration|incinerator|boiler|roof|vehicles?$|engine|truck|apparatus|rescue (one|tool)|\bscba\b|^equipment$|water main|main crossing|sewer|drain|trail|improvements|field|dam\b|building|elevator|generator|retainage|grit|penstock|meters|valves|pipe|fencing|backhoe|explorer|line cars|alerting system|two-way|furniture|hvac|airfield lighting|runway lighting|shelters|infrastructure|chestnut|traffic light|economizer|centrifuge|rotodiff|rotating|refactory/i,
    },
    note: "Capital construction and its materials, vehicles and capital equipment, and the named sewer, water, airport, park and building projects.",
  },
  {
    id: "man-contracted-services",
    category: "contractors_and_it",
    when: {
      name: /contract|service|manpower|custodial services|law enforcement|rescue & fire|security|shuttle|snow (removal|rem)|snowrem|hauling|removal|cleaning|temporary|laundry|detail|police duty|catch basin|sludge (removal|management)|root control|dig safe|backflow/i,
    },
    note: "Contracted operations: solid waste collection, facilities management, airport police, rescue and fire, custodial, parking and other services.",
  },
  {
    id: "man-operations",
    category: "agency_operations",
    when: {
      name: /suppl|inventory|postage|mail|repair|maint|chemical|chlorine|hypchlorite|sulf|polymer|salt|sand|advertising|marketing|rent|lease|p-card|card|uniform|tires|batteries|books|dues|fees|licen|travel|training|staff|ammunition|clothing|gear|lubricant|parts|printing|equipment|tools|provisions|safety|elections|employee services|microfilm|medical|special investigations|k-9|incidentals|misc|other costs|other services|special projects|contingency|meetings|reading|radio|microfilms|dinner|air service|regular salary|lighting|ash|toters|lab|water reading|chlorination|hardware/i,
    },
    note: "Running departments: supplies, inventory, chemicals, repairs and maintenance, postage, advertising and marketing, rent and leases, purchasing-card purchases, uniforms and dues.",
  },
  {
    id: "man-department-projects",
    category: "construction",
    when: { agency: CAPITAL_DEPARTMENTS },
    note: "Other descriptions of the sewer, water, highway, airport, facilities, parks, fire and parking departments, which name a project or a purchase for one.",
  },
];
