// Las Vegas payments mapped onto the shared "what they bought" categories. The table has no
// numeric object code: each line carries the City's expenditure activity type
// (EXPENDITURE_ACTIVITY_TYPE, `code` and `name`), the paying department (`agency`) and the fund
// (`program`). Each mapped row keeps its activity type. Rules run from specific to general; the
// activity types were listed with their yearly dollars, departments and funds, and the largest
// checked by hand (December 14, 2026).
import type { CategoryRule } from "../lib/category-map.ts";

/** Capital project funds ("ROAD & FLOOD CPF", "GENERAL CAPITAL PROJECT FUND", "IT CIP Projects"). */
const CAPITAL_FUND = /\b(CPF|CAPITAL|CIP|CONSTRUCTION|EQUIPMENT ACQUISITION)\b/i;

export const LV_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "lv-contract-retention",
    category: "construction",
    when: { name: /^CONTRACTS PAYABLE/i },
    note: "Retention held on construction contracts and paid to the contractors on completion (capital project funds).",
  },
  // Taxes, fees and deposits the City collects for others or holds, paid on or refunded.
  {
    id: "lv-room-taxes-for-others",
    category: "other",
    when: { name: /ROOM TAX/i },
    note: "Room taxes the City collects and pays on to the Las Vegas Convention and Visitors Authority, the State, the school district, the stadium authority and transportation programs (agency and special revenue funds). They are the other bodies' taxes, not City purchases.",
  },
  {
    id: "lv-collections-for-others",
    category: "other",
    when: {
      name: /(PAYABLE|BOND FILING FEE|CHEMICAL ANALYSIS FEE|BUILDING TRANSPORTATION FEE|LIVE ENTERTAINMENT TAX|STATE ASSESSMENT FEE|RESIDENTIAL PARK CONSTRUCTION TAX|FUNDS HELD FOR OTHERS|TAXROLL|PROPERTY TAXES PAID|REAL PROPERTY TAX|IMPACT FEES|TORTOISE HABITAT FEES)/i,
    },
    note: "Court assessments, taxes and fees the City collects for the State and other bodies and pays on ('... Payable', bond filing and chemical analysis fees from the municipal court bail fund, the building transportation fee, the live entertainment tax), and property taxes paid.",
  },
  {
    id: "lv-refunds-and-deposits",
    category: "other",
    when: {
      name: /(REFUND|REBATE|DEPOSITS|PERFORMANCE BONDS|UNCLAIMED|SUSPENSE|CONTRA\b|^A \/ R|ACCOUNTS RECEIVABLE|RETURNED CHECKS|FORECLOSURE REDEMPTION|FORFEITED BAIL|RESTITUTION|ELKHORN CONNECTION RESERVE|INTEREST ON RETENTION|DEFERRED REVENUE|DUE FROM OTHER GOVERNMENTS|FINES|LICENSES|REVENUES?$|^(PARKING (METER|METER HOOD|LOT) FEES|TRAFFIC SCHOOL FEES|WORK PROGRAM FEES|COURT CONSTRUCTION ASSESSMENT FEES|COURT ADMINISTRATIVE ASSESSMENTS|U\.F\.C PERMIT FEES|I\.W\.S PERMIT FEES|DRAINAGE STUDY FEES|CULTURAL ACTIVITY FEES|TRANSIENT PARKING FEES- CREDIT CARDS|IN- HOUSE ARREST FEE|MISCELLANEOUS COURT FEES|TRAFFIC FEES|EVENT PARKING FEES|CONTRACT PARKING FEES|PLANNING & DEVELOPMENT FEES|SPECIAL INSPECTION FEES|BUSINESS LICENSE APP FEE|COURT PROGRAM FEES|ASSESSMENT CENTER FEES|FINANCIAL COUNSELING FEES|LIFE SAFETY SYSTEM PERMITS|MISCELLANEOUS FEES|DATA PROCESSING FEE)$|^ZONING$|VALIDATIONS|OCCUPATIONAL|PROGRAM REGISTRATION|CITY HALL RENTALS|LEISURE EQUIPMENT RENTALS|S\.I\.D LATE PENALTY|LATE CHARGES|SALE OF CAPITAL ASSETS|LOSS ON DISPOSAL|CAPITAL RECOVERY|CAP RECOVERY|TRANSFERS (IN|OUT)|OTHER REIMBURSEMENTS|INSURANCE REIMBURSEMENT|CONTRIBUTIONS FROM|FEDERAL GRANTS|STATE GRANTS|LOCAL GRANTS|BENEFITS$|SIGN CODE FEE|CREDIT CARD CONVENIENCE FEE|^SERVICE FEE$|FACILIT(Y|IES) CHARGES|INTERNAL CHARGES|CHARGES FOR|C\.I\.P REVENUE DISTRIBUTION|OTHER LIABILITY|AGENCY REAL ESTATE|ROOM TAX$|UTILITY FRANCHISE TAX REBATES|MUNICIPAL COURT DEPOSITORY)/i,
    },
    note: "Refunds, returned deposits and bonds, unclaimed money paid to its owners, bail and restitution paid on, and other lines named for the revenue or balance-sheet account they settle.",
  },
  {
    id: "lv-settlements",
    category: "other",
    when: { name: /^SETTLEMENTS & JUDGEMENTS$/i },
    note: "Settlements and judgments, paid from the liability insurance fund.",
  },
  // Pay withheld from employees and paid on for them.
  {
    id: "lv-pensions",
    category: "pensions",
    when: { name: /^(P\.E\.R\.S|EMPLOYEE RETIREMENT|DEFERRED COMP)/i },
    note: "Payments to the Public Employees' Retirement System of Nevada and retirement plans.",
  },
  {
    id: "lv-payroll-withholdings",
    category: "agency_operations",
    when: {
      name: /(^DUES\b|^DUES -|AFFILIATION FEE|P\.A\.C$|UNITED WAY|CHILD SUPPORT|EMPLOYEE LOAN|WITHHOLDINGS|PAYROLL|HOURLY WAGES|OVERTIME|TAXABLE MILEAGE|UNIFORM & CLOTHING ALLOWANCE|FLEX - ADMIN FEE|N\.V PREPAID TUITION)/i,
    },
    note: "Union dues, charitable gifts, child support, prepaid tuition and other amounts withheld from City pay and paid on for employees, and a few pay lines; counted as the cost of running departments.",
  },
  {
    id: "lv-insurance",
    category: "insurance_and_claims",
    when: {
      name: /(INSURANCE|HEALTH PREMIUMS|PREMIUMS PAID|CLAIMS PAID|CLAIMS EXPENSE|SUPPLEMENTAL LIFE|L\.T\.D|DISABILITY|PROPERTY DAMAGE|WORKERS|EXECUTIVE PHYSICAL|WELLNESS)/i,
    },
    note: "Employee health, dental, vision and life insurance, the self-insured health, workers' compensation and heart-lung claims, liability and property insurance premiums and their administration.",
  },
  {
    id: "lv-debt",
    category: "debt_payments",
    when: {
      name: /(NOTE INTEREST|ARBITRAGE|BOND ISSUANCE|FISCAL CHARGES|MISCELLANEOUS LOAN FEES)/i,
    },
    note: "Interest on the Redevelopment Agency's tax increment notes, arbitrage rebates, bond issuance services and paying-agent fees.",
  },
  {
    id: "lv-jail-medical",
    category: "medical_care",
    when: { name: /^MEDICAL SERVICES$/i },
    note: "Medical services, most of them for people held in the City's detention center (Department of Public Safety), the rest for the fire department.",
  },
  // Aid and grants.
  {
    id: "lv-hud-drawdowns",
    category: "grants_to_organizations",
    when: { name: /^(DRAWDOWN REQUESTS|LOANS \/ GRANTS|NON- GOVERNMENTAL GRANTS)$/i },
    note: "Federal housing and community development grants (CDBG, HOME, HOPWA, emergency shelter) paid to the organizations that carry them out, and housing loans and grants.",
  },
  {
    id: "lv-contributions",
    category: "grants_to_organizations",
    when: {
      name: /(GENERAL CONTRIBUTIONS|OTHER CONTRIBUTIONS|DONATIONS|SPONSORSHIPS|N\.R\.S 19\.031)/i,
    },
    note: "Contributions to organizations, among them the Smith Center for the Performing Arts.",
  },
  {
    id: "lv-other-governments",
    category: "aid_to_local_governments",
    when: {
      name: /(OTHER GOVERNMENTS|REGIONAL TRANSPORTATION COMMISSION|REGIONAL FLOOD CONTROL|NEVADA DEPT OF TRANSPORTATION|L\.V\.V\.W\.D|VALLEY WATER DIST|POLICE SERVICES - LVMPD|INMATE HOUSING|LAS VEGAS COMMUNITY INVESTMENT CORPORATION)/i,
    },
    note: "Payments to other governments: contributions and reimbursements, the Regional Transportation Commission, the flood control district, the water district's capital charges and Metropolitan Police services.",
  },
  {
    id: "lv-aid-to-people",
    category: "aid_to_individuals",
    when: {
      name: /(DIRECT CLIENT SERVICES|HOMELESS PREVENTION|HOUSING WITH A CASE MANAGER|HOUSING ASSISTANCE|HOUSING SERVICES|IN- PATIENT RESIDENTIAL|DAILY STIPEND|SPECIALTY COURT INCENTIVES|BASIC NEEDS|SNACK PROGRAMS|WHEEL CHAIRS|EDUCATIONAL ASSISTANCE|CASE MANAGEMENT|COUNSELING|PROF REHABILITATION|BUSES \/ TRANSPORTATION|FIELD TRIP|RELOCATION)/i,
    },
    note: "Services and help paid for people: rent and shelter, homelessness prevention and housing with case management, residential treatment, counseling, specialty court incentives, youth stipends and trips.",
  },
  // Capital.
  {
    id: "lv-capital",
    category: "construction",
    when: {
      name: /^(BUILDINGS|ROADWAYS?|ROADWAY|SEWER PLANT IMPROVEMENTS|STORM DRAINAGE|R\.O\.W - ACQUISITION|R\.O\.W - MISCELLANEOUS|LAND IMPROVEMENTS|LAND|SANITARY SEWER LINES|BUILDING IMPROVEMENTS|MACHINERY & EQUIPMENT|VEHICLES|INFRASTRUCTURE|TRAFFIC SIGNALS & LIGHTING|TRAFFIC SIGNAL & LIGHTING|TRAFFIC PAVEMENT MARKERS?|TRAFFIC PAVEMENT MARKER|TRAFFIC SIGNAGE|NEW CONSTRUCTION|FACILITY REHAB|REHAB \/ IMPROVEMENTS|INTERNAL COMPUTER EQUIPMENT|EQUIPMENT REPLACEMENT|FLEET ADDITION EXPENSE|PERS COMPUTER ADD EXPENSE|VIDEO EQUIPMENT|LABOR BUILDINGS|SEWER CONNECTION FEES|ROOF REPAIRS \/ REPLACEMENTS)( SERVICES| SUPPLIES)?$/i,
    },
    note: "Buildings, roads, storm drains, sewer plant and lines, rights of way, land and land improvements, traffic signals, vehicles and equipment, with their services and supplies lines.",
  },
  {
    id: "lv-noncapital-projects",
    category: "construction",
    when: { name: /^C\.L\.V NON - CAPITAL EXPENDITURES$/i, program: CAPITAL_FUND },
    note: "Project spending that is not capitalized, paid from capital project funds.",
  },
  // Contracted and professional services.
  {
    id: "lv-professional-services",
    category: "contractors_and_it",
    when: {
      name: /(PROFESSIONAL SERVICES|CONTRACT SERVICES|ARCHITECT & ENGINEERING|CONSULTANTS|LEGAL SERVICES|AUDITING|SOFTWARE|ANIMAL SHELTER CONTRACT|ALARM & SECURITY|SECURITY SERVICES|TEMPORARY STAFFING|INTERPRETING|APPRAISAL|ELECTRONIC MONITORING|SCREENINGS & DATA COLLECTION|SUPPORT SERVICES|COLLECTION FEES|CHEMICAL ANALYSIS FEE|DRUG TESTING CONFIRMATIONS|C\.P\.R VENDORS|MAINT - COMPUTERS|P\.C APPLICATIONS|INSURANCE ADMIN|PROGRAM COORDINATOR|TITLE SERVICES|ARTISTIC SERVICES|TOURING ARTISTS|LOCAL ARTISTS|SPORTS OFFICIALS|GUEST SPEAKER|ENTERTAINMENT$|D\.J SERVICES|VIDEO PRODUCTION|ADMINISTRATION$|ADMINISTRATIVE FEES|COURT COUNSELING FEES|WITNESS FEES|MAINTENANCE VENDORS)/i,
    },
    note: "Professional, legal, audit, consulting and contracted services, software and its maintenance, security, the animal shelter contract, interpreters and performers.",
  },
  {
    id: "lv-miscellaneous",
    category: "other",
    when: {
      name: /^(OTHER MISCELLANEOUS EXPENSES|OTHER MISCELLANEOUS|C\.L\.V NON - CAPITAL EXPENDITURES|DEFAULT OTHER EXPENSE|OTHER PYMT CHARGES|OPERATING COSTS|OTHER OUTSIDE CONTRACTORS|COURT PROGRAM FEES)$/i,
    },
    note: "Lines the City records only as miscellaneous or other expenses (much of it COVID-19 relief and parking), and non-capital project spending outside capital funds; the table does not say what was bought.",
  },
  // Running departments.
  {
    id: "lv-operations",
    category: "agency_operations",
    when: {
      name: /(ELECTRICITY|^PERMITS$|^PERMIT FEES$|PAPER PRODUCTS|CUSTOMER SERVICE AND PAYMENT CENTER|^WATER$|^GAS$|GAS UTILITY|SEWER SERVICE|SEWER SERVICES|SEWER REPAIRS|TELEPHONE|NETWORK|INTERNET|CABLE|SUPPLIES|MATERIALS|MAINTENANCE|MAINT -|REPAIRS?|P\.CARD LIABILITY|CREDIT CARD CLEARING|A \/ P ACCRUAL|INVENTOR|PREPAID EXPENSE|WASTE REMOVAL|CUSTODIAL|LANDSCAP|FUEL|DIESEL|GASOLINE|OIL & LUBRICANTS|PARTS|TIRES|RENTAL|LEASE|RENT$|TRAVEL|TRAINING|SEMINARS|CERTIFICATIONS|DUES & SUBSCRIPTIONS|MEMBERSHIPS|ASSOCIATION FEES|UNIFORM|LAUNDRY|POSTAGE|SHIPPING|FREIGHT|PRINT|COPYING|ADVERTISING|LEGAL PUBLICATIONS|MILEAGE|BANKING|SMALL TOOLS|EQUIPMENT|FURNISHINGS|TABLES & CHAIRS|BOOKS|CATERING|GROCERIES|FOOD|MEALS|KITCHEN|AWARDS|COSTUMES|DECORATIONS|SETS \/ PROPS|GIFT CARDS|PORT- A- POTTIES|STORAGE|MICROFILM|RECORDERS FEES|BOARDS & COMMISSIONS|COUNCIL EVENTS|FUND RAISING|COMMUNITY EVENTS|LEAGUES|ABATEMENT COSTS|E\.M\.S TRANSPORT|VEHICLE|TOWING|PARKING FEES|PARKING$|DATA PROCESSING|PERSONAL PROTECTIVE|SOFTWARE EXPENDITURE|NON - CAPITAL IMPROVEMENTS|WINDOW|STAFF|BOND FILING FEE|POLICE PROTECTIVE|FITNESS|SPORTS EQUIPMENT|ARTS AND CRAFT|EXPEDITED|HAZARDOUS|TREASURY|INSURANCE & BONDS|FLOOD DAMAGE|ASSESSMENT CENTER|FINANCIAL COUNSELING|TRAVEL & TRANSPORTATION|CONSTRUCTION EQUIPMENT RENTAL|FENCE RENTAL|NON- EMPLOYEE TRAVEL|PLANNING & DEVELOPMENT FEES|SPECIAL INSPECTION FEES|BUSINESS LICENSE APP FEE)/i,
    },
    note: "The cost of running departments: utilities, telephones and networks, supplies, repairs and maintenance, fuel and vehicle parts, rent and rentals, travel and training, uniforms, printing and postage, purchasing-card bills, inventory purchases and bank fees.",
  },
];
