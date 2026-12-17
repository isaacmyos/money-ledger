// New York's payment purposes (Statewide Financial System account descriptions, the export's
// "Purpose") mapped onto the shared "what they bought" categories. First match wins. Purposes have
// no codes, so rules match the description. A voucher charged to several accounts lists them all,
// joined by "; " in alphabetical order; such a payment goes to the first rule that matches any of
// its accounts, so the rules run from the largest program purposes to the general ones.
//
// "Local Grants And Public Assist" holds about $90-110 billion a year, so for it the paying agency
// and the kind of payee decide (pipeline/checkbooks/ny/config.ts, nyPayeeKind), the way the
// recipe splits grant accounts by program and payee type.
import type { CategoryInput } from "../lib/assemble.ts";
import { mapCategory, type CategoryRule } from "../lib/category-map.ts";
import type { NyYearData } from "./fetch.ts";

const GRANTS = /Local Grants And Public Assist|Local Assistance Advance Payments|Retainage Grants/;

export const NY_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "ny-pensions",
    category: "pensions",
    when: {
      name: /Pension Fund Contributions|Supplemental Pension Payments|Survivor Benefits|Accidental Death Benefits/,
    },
    note: "The State's contributions to the Employees' and Police and Fire Retirement Systems, supplemental pensions and death benefits",
  },
  {
    id: "ny-employee-insurance",
    category: "insurance_and_claims",
    when: {
      name: /Health Insurance|Dental Insurance|Vision Care|Retiree Premium|Retiree Hmo|Medicare Part B|Employee Benefit Fund|Employee Benfeit Fund|Group Life Insurance|Income Protection|Dependent Care|Fringe Benefit Escrow|Unemployment Insurance Tax|FICA/,
    },
    note: "The State Health Insurance Program's premiums and claims for employees and retirees (including local governments that join it), employee benefit funds, the fringe benefit escrow and employer taxes",
  },
  {
    id: "ny-workers-comp-and-insurance",
    category: "insurance_and_claims",
    when: {
      name: /Workers' Compensation|Insurance \(Non-Employee\)|Property Casualty Insurance|Risk Management|Auto Accident Claims/,
    },
  },
  {
    id: "ny-debt-service",
    category: "debt_payments",
    when: {
      name: /Principal|Principle|Fixed Rate Interest|Swap|Bond Interest|Security Interest|Debt Service Offset|Letter Of Credit|Remarketing|Auction Agent|Underwriters|Broker - Dealer|Financial Advisor Fee|Interest On Leases, Loans & Claims|Interest - Grants To Others|Intangibles Amortization|(^|; )Trustee(;|$)/,
    },
    note: "Bond principal and interest paid to trustees and paying agents, interest on federal loans and claims",
  },
  {
    id: "ny-grants-student-aid",
    category: "aid_to_individuals",
    when: { name: GRANTS, agency: /Higher Education Services/i },
    note: "Tuition Assistance Program and other student aid, paid to colleges for their students",
  },
  {
    id: "ny-grants-unemployment-benefits",
    category: "aid_to_individuals",
    when: { name: GRANTS, payeeType: /^Unemployment benefit run$/ },
    note: "Unemployment insurance benefits, recorded as one payee line for all claimants",
  },
  {
    id: "ny-grants-state-accounts",
    category: "transfers_within_government",
    when: { name: GRANTS, payeeType: /^(State agency|State public authority|Other state)/ },
    note: "Money passed to state accounts (the Labor Department's unemployment clearing account, dedicated and debt service accounts held by trustees) and to state public authorities (the Urban Development Corporation, the Dormitory Authority, the MTA, the Housing Finance Agency), which spend it again; the authorities' own payments are not in this checkbook",
  },
  {
    id: "ny-grants-health-local",
    category: "aid_to_local_governments",
    when: {
      name: GRANTS,
      agency: /Health|Addiction Services/i,
      payeeType: /^(Local government|School district)/,
    },
    note: "Public health and mental health aid paid to New York City and the counties",
  },
  {
    id: "ny-grants-medical",
    category: "medical_care",
    when: {
      name: GRANTS,
      agency:
        /^(Health, Department of|Mental Health, Office of|Addiction Services and Supports, Office of)$/i,
    },
    note: "Health care paid for people: the Medicaid share paid through this checkbook (the federal Medicare Part D payment, hospital and insurer payments), the Essential Plan, and mental health and addiction services; most Medicaid claims are paid through eMedNY, outside this checkbook",
  },
  {
    id: "ny-grants-programs-for-people",
    category: "aid_to_individuals",
    when: {
      name: GRANTS,
      agency:
        /Temporary and Disability Assistance|Children and Family Services|Developmental Disabilities|Aging, State Office|Victim Services/i,
    },
    note: "Public assistance, SNAP and energy aid, child welfare, foster care and child care, services for people with developmental disabilities and older people; much of it paid through New York City and the counties, which administer these programs",
  },
  {
    id: "ny-grants-higher-education",
    category: "higher_education",
    when: { name: GRANTS, agency: /^(City University of New York|State University of New York)$/i },
    note: "Operating aid for the City University's colleges (paid to New York City) and SUNY's community colleges",
  },
  {
    id: "ny-grants-schools",
    category: "aid_to_schools",
    when: { name: GRANTS, agency: /^Education, Department of$/i },
    note: "School aid and other Education Department aid, including aid to libraries, preschool special education and the Teachers' Retirement System contributions withheld from school aid",
  },
  {
    id: "ny-grants-to-schools",
    category: "aid_to_schools",
    when: { name: GRANTS, payeeType: /^(School district|Charter school)/ },
  },
  {
    id: "ny-grants-to-people",
    category: "aid_to_individuals",
    when: { name: GRANTS, payeeType: /^(Name reads as a person|Name withheld|Pooled one-time)/ },
    note: "Grants whose payee is a person, withheld, or a pool of one-time payees",
  },
  {
    id: "ny-grants-local",
    category: "aid_to_local_governments",
    when: { name: GRANTS, payeeType: /^Local government/ },
  },
  {
    id: "ny-grants-organizations",
    category: "grants_to_organizations",
    when: { name: GRANTS },
  },
  {
    id: "ny-transfers",
    category: "transfers_within_government",
    when: {
      name: /Interagency|Bank Transfer To General Checking|Chargeback|Sole Custody Account|Allocated|Restricted and Fiduciary Depos|Public Authority Payments/,
    },
    note: "Charges from one state agency to another (printing, space, IT, fuel), allocations, and transfers between state bank accounts",
  },
  {
    id: "ny-local-taxes",
    category: "aid_to_local_governments",
    when: { name: /School Tax On Public Lands|PILOT/ },
    note: "Property taxes and payments in lieu of taxes on state land, paid to counties, towns and school districts",
  },
  {
    id: "ny-capital",
    category: "construction",
    when: {
      name: /Highway\/Roads|Bridges|Building Construction|Building Improvements|Building Purchase|Land Purchase|Land Improvements|Land Preparation|(^|; )(Rail|Aviation|Natural)(;|$)|Railway Acquisition|Ports\/Canal|Environmental Cleanup|Installed Equipment|Retainage|Easements|Lease Improvements|Asbestos|Energy Performance Contracts|Acquisition|Community Improvement|Capital Cost\/Fee|Acquisition-Highway/,
    },
    note: "Roads, bridges, buildings, land, rail and airport capital, environmental cleanup, and vehicles and equipment bought as capital assets",
  },
  {
    id: "ny-scholarships",
    category: "aid_to_individuals",
    when: { name: /Scholarships|Stipends\/Honorarium\/Annuities/ },
  },
  {
    id: "ny-medical-services",
    category: "medical_care",
    when: {
      name: /Clinical & Laboratory|Physician|Psychiatrist|Psychologist|(^|; )Nursing(;|$)|Pharmacist|Dental Services|(^|; )Hospitals(;|$)|Physical Therapist|Occupational Therapist|Speech Language|Medical\/Lab Technicians|Respiratory Therapist|Midwifery|Ophthalmic|Home Health Aides|Nursing Aide/,
    },
    note: "Medical, dental and therapy services paid for people in state care and custody",
  },
  {
    id: "ny-professional-services",
    category: "contractors_and_it",
    when: {
      name: /Consult|Software|Applications Development|Systems Integration|Data Management|Programming|Help Desk|Network Design|Cloud Computing|Engineers|Architect|Research & Analysis|Auditing|Accounting|Actuarial|Appraisal|Legal Aid|Civil Legal|Attorney|Assigned Counsel|Advocacy|Expert Witness|Arbitrator|Alternative Dispute|Judicial Hearing|Court Reporter|Transcription|Interpretation|Administrative & Clerical|Call Centers|Project Management|Educational Services|Management of State Facilities|Industrial Services|Environmental Assessment|Health Management Services|Client Services|Case Management|Client\/Inmate Transportation|Record Management Services|Creative|Pr Mgr|Promotional Adv|Statistical|Photographer|Performers|Process Service|Fingerprinting|Reservation Services|Lab Tech|Dispatcher|Guards|Courier|Movers|Employee Shuttles|Laundry Prof Svcs|Food Preparation|Preservation Services|Lockbox|Credit Card Deposit|EBT Fees|Administrative Fee|Professional Service Advance|Contract Serv|Internet Services|Enterprise License|Hardware\/Software Installation|Online\/Digital|Counseling|Dietetics|Veterinarian|Medical Secretaries|Physicians Assistant|Industrial Truck|Cooling Refrigeration|Security Alarm|Elevators|HVAC|Boilers|Generators|Electrical$|Plumbing|Fire Alarm/,
    },
    note: "Professional, technical, legal and IT services, temporary staff, engineering and design, contracted operations and building systems service",
  },
  {
    id: "ny-settlements-and-other",
    category: "other",
    when: {
      name: /Court Of Claims|POL - |Settlement|Judgments|Administrative Or Contractual|Restitution|Escrow Payments|Abandoned Property|Prompt Payment Interest|Prompt Contracting Interest|Interest On Late Payment|Court Ordered Fees|Small Claim|Jury Svs|Advance - |Lapsed Advance|NPS Advance|PPy Int Cl|Unknown|^0$/,
    },
    note: "Court of Claims and other settlements and judgments, escrow payments, jurors' per diem, advances and interest on late payments",
  },
  {
    id: "ny-refunds",
    category: "other",
    when: { name: /Refunds?|Uncashed Checks|Rebates|Reimbursements - All Other|Redeposit/ },
    note: "Tax refunds paid by the Department of Taxation and Finance, unclaimed funds returned to their owners, and refunds of fees and unspent federal grants",
  },
  {
    id: "ny-pay-and-travel",
    category: "agency_operations",
    when: {
      name: /Regular Employee|Temporary Employee|Student - Temp|Student Assistant|Adjuncts|Seasonal|211\/212|Inmate\/Client Wages|Employee Expense|Employee Travel|Travel|Conf\/Training|Tuition Reimbursement|Parking & Other/,
    },
    note: "Pay outside the payroll system, travel and training; any payment to a person is only counted among individuals",
  },
  {
    id: "ny-operations",
    category: "agency_operations",
    when: {
      name: /Suppl|Supppl|Unclssfd|Computer Accessories|Sales And Use Tax|Highway Use Tax|Rent|Lease|Electricity|Gas|Water|Sewer|Steam|Oil|Diesel|Fuel|Propane|Coal|Wood|Methane|Hydrogen|Utilities|Chilled|Heat And Cooling|Phone|Telecom|Telecommnction|Radio|Television|Tv\/Cinema|Postage|Shipping|Mail|Print|Reproduction|Publications|Newspaper|Advertising|Subscription|Repairs|Maintenance|Custodial|Cleaning|Pest Control|Lawn|Snow Removal|Rubbish|Waste|Laundry|Linens|Security|Memberships|Fee|Permits|Taxes|Tax Escalation|Operating Cost Escalation|Assessments|Equipment|Computers|Peripherals|Furnishings|Artwork|Books|Procurement Card|Indirect Costs|Manufactur|Manufufactur|Inventory|Food|Videoconferencing|Storage|Mobile Phones|Personal Digital|Telephones|Media|Server|Mainframe|Thin Client|Assistive Technology|Vehicle|Parking|Highway Maintenance|Photography|Personal Comm|Telecom Storage|Low Sulfur|Bio Oil|Compressed Natural Gas|Sales - |Fines|Gifts|Commissions|Direct Federal Receipts|Due From Employee|A\/R - Other|Administrative Recoveries|Agency Derived|Forfeited|Muni Refunds|Interest Payable/,
    },
    note: "Supplies, rent, utilities, fuel, telecommunications, postage, printing, repairs, equipment that is not a capital asset, purchasing cards and fees",
  },
];

export const MULTIPLE_PURPOSES = "Several purposes";

/** The state category a ledger row is shown under: its purpose, or one label for vouchers charged
 *  to several purposes (their accounts are listed in the export, joined by "; "). */
export function nyStateCategory(purpose: string): { code: string; name: string } {
  return purpose.includes("; ")
    ? {
        code: MULTIPLE_PURPOSES,
        name: "Several purposes on one voucher (mapped by the first rule any of them matches)",
      }
    : { code: purpose, name: purpose };
}

function nyMapped(agency: string, purpose: string, payeeKind: string) {
  return mapCategory(NY_CATEGORY_RULES, {
    code: purpose,
    name: purpose,
    agency,
    payeeType: payeeKind,
  });
}

const grantKeys = new Map<string, boolean>();
/** Whether a ledger row (agency, purpose, payee kind) maps to Grants to organizations, asked
 *  once per row key. */
export function isNyGrant(
  key: string,
  agency: string,
  purpose: string,
  payeeKind: string,
): boolean {
  let g = grantKeys.get(key);
  if (g === undefined) {
    g = nyMapped(agency, purpose, payeeKind).category === "grants_to_organizations";
    grantKeys.set(key, g);
  }
  return g;
}

/** The ledger's rows by purpose, its grant rows split by payee (lib/grant-rows.ts). */
export function nyCategories(d: NyYearData): CategoryInput[] {
  return d.grants.split(
    d.ledger.map((r) => ({
      key: `${r.agency}\u0000${r.purpose}\u0000${r.payeeKind}`,
      row: {
        ...nyStateCategory(r.purpose),
        ...nyMapped(r.agency, r.purpose, r.payeeKind),
        cents: r.cents,
      },
    })),
  );
}
