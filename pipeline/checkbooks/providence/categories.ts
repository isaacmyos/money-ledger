// Providence's expense accounts (expense_category, "name (number)") mapped onto the shared "what
// they bought" categories. The City's departments use the City's own accounts; the Providence
// Public School District uses the Rhode Island Uniform Chart of Accounts (UCOA). The two charts
// reuse some numbers with different names (53402 is the City's "GARBAGE PICK UP" and the schools'
// "Legal Services"; 52203 is "INTEREST PAYMENTS - MASTER LEASES" and "Teacher/Admin Pension -
// ERSRI"), so the rules match the account's name, exactly and ignoring case. Rules were checked by
// hand against each account's largest payees in FY2017-FY2026 (run.ts --rules). "TUITION" (52705)
// is Public Safety's training and degree courses for its staff, so it is running the City.
//
// Each row passed to the rules: code (the account number), name (the account name), agency (the
// readable service), program (the department as published) and payeeType ("person", "government",
// "organization" or "unknown", from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** An exact, case-insensitive match on any of the account names; spacing is tidied first. */
const names = (...list: string[]) =>
  new RegExp(
    `^(?:${list.map((n) => escape(n.replace(/\s+/g, " ").trim()).replace(/ /g, "\\s+")).join("|")})$`,
    "i",
  );

/** Grants and program payments to service providers, split by who was paid. */
const GRANTS = names(
  "PROGRAM EXPENSE",
  "GRANT EXPENDITURES",
  "CONTINGENCIES",
  "TRANSFER - COUNCIL CONTINGENCY",
  "NEIGHBORHOOD SERVICES",
  "ENROLLMENTS",
  "YOUTH ACTIVITIES",
);

export const PROVIDENCE_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions: the Employees' Retirement System's annuity payments and rollovers, death benefits.
  {
    id: "providence-pensions",
    category: "pensions",
    when: {
      name: names(
        "ANNUITY RESERVE - OPTION FOUR",
        "ANNUITY PAYMENTS AND WITHDRAWALS",
        "PENSION RESERVE EXPENSE",
        "EMPLOYEE DEATH BENEFITS",
        "Death Benefit",
        "CITY OF PROVIDENCE PENSION EXPENSE",
        "Teacher/Admin Pension - ERSRI (Defined Benefit)",
        "403b Contributions",
        "Union Benefits and Pension",
      ),
    },
    note: "Annuity Reserve - Option Four and Annuity Payments and Withdrawals (the Employees' Retirement Fund's payments for retirees, mostly rollovers to their custodians), Pension Reserve Expense, Employee Death Benefits, pension and 403(b) contributions",
  },

  // Health plans, insurance and claims for employees and retirees.
  {
    id: "providence-insurance",
    category: "insurance_and_claims",
    when: {
      name: names(
        "PLAN 65 MEDICARE PREMIUMS",
        "BLUE MEDICARE RX PART D",
        "MEDICAL PREMIUMS - BLUE CHIP",
        "Health and Medical - Self Insured / Retiree (Transfer)",
        "SCHOOL DEPARTMENT ADMIN FEES",
        "FIRE ADMIN FEES",
        "CITY ADMIN FEES",
        "POLICE ADMIN FEES",
        "WATER SUPPLY BOARD ADMIN FEES",
        "Property/Liability Insurance",
        "BUILDING INSURANCE",
        "LIABILITY INSURANCE",
        "INSURANCE",
        "Life",
        "Vision",
        "DIRECTORS AND OFFICERS INSURANCE",
        "B.C. STOP LOSS INSURANCE",
        "Worker's Compensation Medical (Self Insured)",
        "Worker's Compensation (Self Insured)",
        "MEDICAL SERVICES - WORKMANS COMPENS",
        "WORKER'S COMP-RX",
        "Unemployment Insurance",
        "STATE UNEMPLOY COMP",
        "PRESCRIPTION CLAIMS",
        "RETIREE MEDICAL",
        "Wellness Program",
        "Employee Assistance Programs",
        "EMPLOYEE ASSISTANCE PROGRAM",
        "LOCAL 1033 BENEFITS EXPENSE",
        "FRINGE BENEFITS",
        "MEDICAL PAYMENT REIMB",
        "HEALTHCARE EE CASH PAYMENT",
        "COURT ORDERED MEDICAL EXPENDITURES",
        "Cafeteria Plan Fees",
        "INJURED EMPLOYEES",
        "INJURY PAYMENTS",
        "POLICE LEGAL FUND",
        "PBA EXPENSES",
      ),
    },
    note: "Retiree and employee health plans (Plan 65 Medicare premiums, Medicare Part D, Blue Chip, dental) and the administrative fees paid to the health plan for each department's members, property and liability insurance, workers' compensation medical and self-insured claims, unemployment insurance, and union benefit and legal funds",
  },

  // Pay accounts: counted, never by person.
  {
    id: "providence-pay",
    category: "agency_operations",
    when: {
      name: names(
        "SALARIES",
        "SALARIES-TEMPORARIES",
        "SALARIES - OTHER",
        "OVERTIME",
        "OVERTIME - SPECIAL EVENTS",
        "Regular Overtime",
        "Regular Salaries (Includes Base/Degree/Long)",
        "Salaries - Substitutes",
        "Professional Day",
        "Sick Leave Bonus",
        "CALL BACK",
        "Stipend - Other",
        "F.I.C.A.",
        "FICA",
        "ELECTION OFFICIALS",
        "POLICE & FIRE DETAILS FOR CITY DEPTS",
        "Police and Fire Details",
        "Housing Allowance",
        "AUTO ALLOWANCE",
        "Auto Allowance",
        "Tuition Reimbursement",
      ),
    },
    note: "Pay accounts that appear in the vendor payments (salaries, overtime, FICA, stipends), election officials, police and fire details, and allowances: counted as running the City; payments to people are only ever in the individuals total",
  },

  // Debt service.
  {
    id: "providence-debt",
    category: "debt_payments",
    when: {
      name: names(
        "PRINCIPAL PAYMENTS - MASTER LEASES",
        "INTEREST PAYMENTS - MASTER LEASES",
        "DEBT SERVICE - PRINCIPAL",
        "DEBT SERVICE - INTEREST",
        "FISCAL AGENTS FEES",
        "PENSION OBLIGATION BOND FEES EXPENSE-OTHER",
      ),
    },
    note: "Master lease principal and interest, debt service principal and interest paid through the register, and fiscal agents' and bond fees",
  },

  // Money passed to schools: charter schools, other districts, special-education placements.
  {
    id: "providence-tuition",
    category: "aid_to_schools",
    when: {
      name: names(
        "Tuition to Charter Schools",
        "Tuition to Other School Districts within the State",
        "Tuition to Educational Service Agencies within the State",
        "Tuition to Educational Service Agencies outside the State",
        "Tuition to Private Sources",
        "Tuition - Other",
        "Student Transportation Purchased from another School Distric",
      ),
    },
    note: "Tuition the School Department pays for Providence students: to charter schools, other districts and educational service agencies, and to private special-education schools (Tuition to Private Sources); and student transportation bought from other districts",
  },

  // Grants and program payments, split by who was paid.
  {
    id: "providence-grants-people",
    category: "aid_to_individuals",
    when: { name: GRANTS, payeeType: PERSON },
    note: "Grants and program payments made to people",
  },
  {
    id: "providence-grants-governments",
    category: "aid_to_local_governments",
    when: { name: GRANTS, payeeType: GOVERNMENT },
    note: "Grants and program payments to public bodies (the Providence Housing Authority, the Providence Public Library's public partners)",
  },
  {
    id: "providence-grants",
    category: "grants_to_organizations",
    when: { name: GRANTS },
    note: "Program Expense (Community Development Block Grant, HOME, HOPWA and ESG subrecipients, workforce and health grants), Grant Expenditures, council Contingencies, Neighborhood Services and Workforce Solutions Enrollments: grants to nonprofits and program providers",
  },

  // Aid paid for people.
  {
    id: "providence-aid",
    category: "aid_to_individuals",
    when: {
      name: names("WORKFORCE I.T.A.", "WORKFORCE O.J.T.", "Student Travel", "Parent Travel"),
    },
    note: "Workforce Individual Training Accounts and On-the-Job Training (training paid for job seekers, to schools and employers), and student and parent travel",
  },

  // Transfers between City funds.
  {
    id: "providence-transfers",
    category: "transfers_within_government",
    when: { name: names("TRANSFER TO ACTIVE MEDICAL INS FUND") },
    note: "Transfer to the active employees' medical insurance fund: money moved between City funds",
  },

  // Capital: construction, land, vehicles and capital equipment.
  {
    id: "providence-capital",
    category: "construction",
    when: {
      name: names(
        "NEIGHBORHOOD REINVESTMENT",
        "URGENT CAPITAL IMPROVEMENTS",
        "STRUCTURES & IMPROVEMENTS",
        "CONSTRUCTION",
        "DEMOLITION",
        "VARIOUS SCHOOL REHAB REHAB PROJECTS",
        "School Construction",
        "Land Improvements",
        "BUILDING",
        "Other Long-term Infrastructure Assets",
        "MISC PROJECT EXPENSE",
        "AUTOS AND TRUCKS",
        "Vehicles",
        "MACHINERY & EQUIPMENT",
        "COMPUTER EQUIPMENT",
        "COMMUNICATION EQUIPMENT",
        "OFFICE FURNITURE",
        "Equipment",
        "Furniture and Fixtures",
        "Technology-Related Hardware",
        "Technology Software (Capital Asset)",
        "LEASED ASSETS",
        "EXAMINING TITLES",
      ),
    },
    note: "Neighborhood reinvestment and urgent capital projects, structures and improvements, school rehabilitation, demolition, land improvements, vehicles and machinery, and the schools' property accounts (equipment, furniture, technology hardware and capital software)",
  },

  // Contracted services, professional and technical services, IT.
  {
    id: "providence-contracts",
    category: "contractors_and_it",
    when: {
      name: names(
        "Custodial Services",
        "CUSTODIAL SERVICES",
        "Transportation Contractors",
        "Food Service Contractors",
        "Other Purchased Professional Ed Services",
        "CONTRACTUAL SERVICES",
        "CONTRACTUAL SERVICES/OTHER SERVICES",
        "CONTRACTUAL SERVICES/TRAINING",
        "PRIVATE CONTRACTORS",
        "Web-based Supplemental Instructional Programs",
        "Professional Development and Training Services",
        "Other Technical Services",
        "INFORMATION TECHNOLOGY",
        "Other Services",
        "OTHER SERVICES",
        "Other Purchased Property Services",
        "Speech Therapists",
        "Interpreters and Translators",
        "Student Assistance",
        "Health Service Providors - For Students",
        "Tutoring Services",
        "Snow Plowing and Removal Services",
        "Alarm & Fire Safety Services",
        "GARBAGE PICK UP",
        "REFUSE PROCESSING",
        "RECYCLING PICK UP",
        "RUBBISH REMOVAL",
        "Rubbish Disposal Services",
        "STREET SWEEPING",
        "WASTE RECYCLING EDUCATION",
        "LEGAL EXPENSES",
        "Legal Services",
        "AUDIT",
        "Auditing/Actuarial Services",
        "Data Processing Services",
        "DATA PROC DIV CHARGES",
        "Testing",
        "CONSULTANTS",
        "MISCELLANEOUS PROFESSIONAL SERVICES",
        "Psychologists",
        "Occupational Therapists",
        "Curriculum Development",
        "Evaluations",
        "Audiologists",
        "Dentists",
        "Physicians",
        "Diagnosticians",
        "Therapists",
        "Social Workers",
        "Orientation and Mobility Specialists",
        "Mentoring",
        "Instructional Teachers",
        "Bus Assistants/Monitors",
        "Performing Arts",
        "Administrative Support",
        "Temporary Clerical Support",
        "Medicaid Claims Provider",
        "Negotiations/Arbitration",
        "COURT REPORTERS",
        "SECURITY",
        "Armored Car Service",
        "AUCTIONEERS SERVICES",
        "RED LIGHT CAMERA FEES",
        "SPEED ZONE CAMERA EXPENSE",
        "SOUND CAMERA REVENUE",
        "Officials/Referees",
        "Cleaning Services",
        "Moving and Rigging",
        "Rodent & Pest Control Services",
        "PEST CONTROL",
        "PERSONNEL RECRUITMENT",
        "BACKGROUND CHECK",
        "PROMOTIONAL EXAMS",
        "SUPPORT SERVICES",
        "EQUESTRIAN UNIT - PROF CARE",
        "SOLAR ENERGY SERVICES",
        "HURRICANE BARRIER MAINTENANCE",
      ),
    },
    note: "School custodial, student transportation and food service contracts, professional education and technical services, therapists and other student services, legal, audit and consulting services, information technology and data processing, trash and recycling collection and refuse processing, traffic camera programs, snow removal and other contracted services",
  },

  // Settlements and other payments.
  {
    id: "providence-claims",
    category: "other",
    when: {
      name: names(
        "PAY OF CLAIMS & DAMAGES",
        "Claims & Settlements",
        "WITNESS FEES",
        "MISC NOT CLASSIFIED",
        "Tax Liability/Penalty",
        "TAXES - REAL ESTATE",
        "SALES TAX EXPENSE",
      ),
    },
    note: "Claims, damages and settlements (paid to claimants and their lawyers), witness fees, taxes and penalties",
  },

  // Running the City: supplies, utilities, rent, repairs, fees, travel and training.
  {
    id: "providence-operations",
    category: "agency_operations",
    when: {
      name: /SUPPL|MATERIAL|REPAIR|MAINT|MAIN & SERVICE|MILEAGE|RENT|UTILIT|HEAT|LIGHT|POWER|GAS|ELECTRIC|WATER|SEW|FUEL|OIL|PROPANE|LUBRICANT|TELEPHONE|INTERNET|WIRELESS|POSTAGE|SHIPPING|PRINT|BINDING|ADVERTIS|DUES|SUBSCRIPTION|FEES|CHARGES|TRAVEL|TRAINING|CONFERENCE|SEMINAR|WORKSHOP|TUITION|UNIFORM|APPAREL|FOOD|CATERING|BOOK|TEXTB|LIBRARY|STATIONERY|OFFICE|TOOLS|TIRES|AUTO PARTS|PARTS|LUMBER|HARDWARE|PLUMBING|GLASS|PAINT|CEMENT|GRAVEL|ASPHALT|LOAM|PIPE|SALT|SNOW|SIGNS|CASTINGS|CHEMICAL|MEDICAL|ATHLETIC|GRADUATION|HONORS|CEREMONIES|SPECIAL EVENTS|MUSIC|EXHIBITS|CURATORIAL|GIFT SHOP|ANIMAL|CANINE|EQUESTRIAN|GUNS|RADIO|ICE MAKING|ZAMBONI|SKATE|SEEDS|AGRIC|PRESERVATION|MISC|OTHER CHARGES|GENERAL AND ADMINISTRATIVE|COPIERS|SOFTWARE|TECHNOLOGY|WEB-BASED|JOB FAIR|TRANSPORTATION|HAZARDOUS|BANK SERVICE|HOUSEKEEPING|SMALL TOOLS|UTILITIES|TELECOM|COMMUNICATIONS HARDWARE|EDUCATIONAL MATERIALS|PROGRAM SUPPLIES|WELLNESS|CUSTODIAL SUPPLIES/i,
    },
    note: "Supplies and materials, utilities (electricity, natural gas, water and sewer, telephone and internet), fuel, rent, repairs and maintenance contracts, fees, postage, printing, advertising, dues, travel, training and conferences, uniforms, food, textbooks and library books, and other costs of running the City and its schools",
  },
];
