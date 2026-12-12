// Phoenix's commitment items mapped onto the shared "what they bought" categories. The checkbook
// gives each payment line a commitment item name only (the City's SAP budget account, its name cut
// to 20 characters: "Amt Prv-Lng-Trm Oblg", "Contract Trans Svcs"), with no number, so the rules
// match the name, and where one item holds different kinds of payment, the department and the
// payee. Rules were checked by hand against each item's largest payees in FY2016-FY2026
// (run.ts --rules).
//
// Each row passed to the rules: code and name (both the commitment item name as published), agency
// (the readable department), program (the payee's name as published, used only to match the
// patterns below; never published) and payeeType ("person", "government", "organization" or
// "unknown", from lib/privacy.ts; withheld names are "person").
import type { CategoryRule } from "../lib/category-map.ts";

const PERSON = /^person$/;
const GOVERNMENT = /^government$/;
/** Regional transit bodies and other governments, by name (Valley Metro Rail is a nonprofit
 *  corporation owned by the cities it serves; the Regional Public Transportation Authority is
 *  Valley Metro's bus agency). */
const PUBLIC_BODY =
  /VALLEY METRO|REGIONAL PUBLIC TRANSPORTATION|^CITY OF|CITY OF$|^TOWN OF|COUNTY|STATE OF ARIZONA|ARIZONA (STATE|DEPARTMENT|DEPT)|AHCCCS|^(TEMPE|MESA|GLENDALE|SCOTTSDALE|CHANDLER|PEORIA|AVONDALE|TOLLESON) CITY/i;
const SCHOOL = /SCHOOL|ELEMENTARY|UNIFIED|SCH DIST|HIGH SCHOOL DIST/i;

/** Bond, lease-purchase and loan principal and interest, refunding, reserves and fees. */
const DEBT =
  /^(Amt Prv-Lng-Trm Oblg|Lease Pur Acc|Lease Pur Accr|Lease\/Purch Pmt|Debt Svc Accr|GO Bond (Principal|Interest)|City Imprv (Interest|Principal)|Other Principal|Other Interest|Interest Exp|Int-External|Arbitrage Rebate|Trustee Fees|Reserve Requirements|Csh-Fisc-Res-Dbt Svc|Spec Assessment Bds|Other Debt Svc Costs|Issuance Costs|BAB Interest Subsidy|DPHC Hotel Bonds|BC-CIC)/;

/** Insurance premiums, the City's self-insurance and employee benefit plans. */
const INSURANCE =
  /(Ins Prem|Insurance|Liability Ins|Cancer Ins|^Medical and Dental$|Self Ins|SelfIns|Liab Ins|Group Life|Workers Comp|Flexrap|Flt Liab|Flt Hull|EAP Benefit|Trauma ?Couns|Sworn (Fire|Police) Counsel|Self Fund ISL|Med\/Det Claims|Long-Term Disab|Self-Insurance Reten|OCIP Costs|Commercial Bonds|Fire-EAP)/;

/** Settlements, awards and damage claims paid. */
const SETTLEMENTS = /^(Legal Settlmnts|Court Awards|Dmg Claim|Liquidated Damages)/;

/** Help paid for or to people: emergency and utility assistance, rent, relocation, rebates. */
const AID_TO_PEOPLE =
  /^(Emergency Assistance|Emerg Assist|EA-|Landlord Incentive|Sec 8 |Sec 8$|Section 8 Prelim|Sec 8 Hard House|Hsg Asst|Reloc Costs|3rd Party Relocation|Rel Adv Svcs|Prop Acq Rel Social|Asst Pmts|Prop Mt Hrd Asst|Comm Utility Assist|Energy Rebates|Water Conserv Rebate|Wtr Conserv Rbt|Energy Eff Savings|Lead Remediation|DES\/LIHEAP|Stipends|DV Shelter Fund|Vol Ldr-Tx free|Resident Wkr|Resident Training|WAP-)/;

/** Grant and subsidy accounts, split by payee. */
const GRANTS =
  /^(Grants and Subsidies|Grants & Subsidies|Variable Oper Rev|Oth Govt Participatn|CDBG Agency Pmts|CDBG Contractor Pmts|Financial Grant Asst|Public Housing Grnts|Federal Grants|State Grants|Sponsorships|Donations|Dele Agency|Supportive Services|Industrial Base Pymt|Event Prtnrg)/;

/** Construction, land, buildings and capital equipment. */
const CAPITAL =
  /(Construct|Constrct|CM@R|^JOC |Design Bid Build|^DB (Prelim|Final)|^DB Construction|Enginrng Const|Const\. Admin|^Land Acq|Easement|Right-of-Way|^Buildings$|^Acq of|^Cons With|^Cons-Oth Govt|^Cons Util|^Motor Vehicles$|^Fixed Assets|^Fixd Asst|^FA-Major|^Capital Outlay|Remodel\/Minr Cap|^Demolition|Terminal Development|Cost to Cure|CIP Cap Outlay|Security Capital|Dev Contr-Aid of Con|^All Other Equipment|^Police Equipment|^Communications Equip|^Telecomm Equipment|^Fare Vend Machines|^Automated Train|^Comm Equip-Replace|^Narrow Banding|^Tele System Platform|^Water Meters|^Fire Hydrants)/;

/** Professional, technical, IT and contracted operating services. */
const CONTRACTS =
  /^(Contract Trans Svcs|Spec Contractual Svc|Cons\/Other Prof Svcs|Engineering Services|Software Agreements|Comp Software Maint|Computer Services|Contr Custodial Svcs|Security Services|Park Management Svcs|Jail Services|Detention|Legal Services|Temp Employment Svcs|Waste Transport Svcs|Recycling Services|Capital Mgmt Svc|Contrct Rvw & Inspt|Testing|Auditing Services|Accounting Services|Research Services|Financial ConsultSvc|Master Plan\/Study|Architectural Svc|Arch\. Const|Ann Svc Design Contr|Environmtl Assessmnt|Archeological Svcs|Public Info Svcs|Medical Services|Veterinary Services|Interpreters|Collection Agncy Svc|Collection Costs|Appraisals|Title Search|Survey$|Percent Arts|Percent for Arts|Event Support Svcs|Venue Support Svcs|Production Supp Svcs|Theater Support|Marketing Services|Advertising Services|GT Dispatch Services|Section 8 Admin Fee|S8 3rd Party Adm Fee|Develop Management|Prop Mgt Costs|Property Mgmt Fee|Asset Management Fee|Prop Management Cost|Client Network Svcs|Client Telecom Svcs|Light Rail Operating|Dial-A-Ride|Gen Bldg Contr Svcs|Rec Ldrship Contrcts|Train\/Dev-Cons\/Instr|City Emp Dev Curric|Managemnt Developmnt|Backgrnd Screen|Diagnostic & Rep Svc|Sec Badge|Security Checks|Audit Svcs|Remote Bag Check-in|Sub-Comp Access Chgs|Diving Services|Courier\/Delivery Svc|Armored Car Service|Court Services|Library Services|Parks\/Recreation Svc|Support Services|Technical Services|Computer Software|Large Data|Application Certific|Systems$|Police Pers Svc Bill|Prop Acq Svcs|Police Wire Taps|Kennel Services|Moving Services|Filming\/Microfilming|Doc Disposal|Printing Services|Lot Cleanings|Board Ups|Energy Effic Testing|Lead Testing|Ops\/|F&S\/|Fac&Svc\/)/;

/** Collections passed on to the State and others (court surcharges and trust money), deposits and
 *  refunds of them, unclaimed property, taxes collected, and clearing accounts. */
const PASSED_ON =
  /^(Trust|.*Surchg|CJEF|MSEF|CEF |FTG |DNA |Prison Constr|State Safety Fund|Justice Safety Fund|Local Safety Fund|Victim Rights Enf|Local JCEF|Tech Reg \(TR\) Fund|State General Fund|FARE |Muni Court Default|Addr Confidntl Assmt|Due Otr Gov|Due to Other Govern|DTOG|Unc Prop|Customer Deposits|Security Deposits|Contribution Refunds|Utility Refund|Refunds Payable|Gas Tax Pmts|PrivLic Tax-Clearing|City Sales Tax Pay|State Sales Tax Pay|Tax Lien Payment|Legal-CP Redemption|Loan Repay Receipts|Library Fees\/Fines|Oth Msc Rec|Other Misc Receipts|Auction Proceeds|Sale-|Gain-Disp|Cost Reimbursement|Recvry-Dmg Claim|ADEQ Op Crt Ex Reimb|Vehicle Impound Fees|Expand Appl Fees|Registration Fees|Pub Park Fac Rental|DSD Service Fees|Public Housng Rental|RealEstate Surcharge|CFD-City Distrib|State Leg-City Contr|PRLD CLASS|Oth Govt|Pmt in Lieu-Prop Tx|Technical Suppt Rev|Library Fees|Rental-Library Stock|Late Payment)/;

/** Balance-sheet and clearing accounts with no purchase behind the name. */
const CLEARING =
  /^(Warrants Payable|Accounts Payable|Accounts Receivable|Other Accr Payables|SUA Elec Pymt Acct|P-Card Clr Bank Acct|Manual Clearing|GR\/IR Clearing|Inter-Company|Equity in Pool Cash|Cash-Over\/Short|Change Funds|Imprest|Imprst|Expenditure Transfer|GAAP-Only Accruals|Invoice Small Diff|Purchase Price Diff|Discounts Taken|Invtry Price Change|Inventory Discounts|Raw Materl Consumed|Prepaid Exp|ESP-Dept Savings|Hum Svcs Contig Acct|Miscellaneous|Other$|Gen Warr Coll Conv)/;

/** Pay and benefits paid by check (contributions, FICA, allowances, reimbursements). */
const PAY =
  /^(FICA|Pens Contrib|Car Allowance|Emp Reimb|Emp Reim-|Sworn Career Enhance|Other Salaries\/Fees|Employee Memberships|ADA Emp Accommodatn|ADA Non-Emp|Wellness Initiatives|Recruitment Costs|Awards\/Recognition|Travel|Business Travel|Training|Conferences|Registration|Subscript\/Membership|Prepaid Exp - Travel|Veh\/Eq Inspect Travl|TraumaCouns)/;

/** Running the City: utilities, fuel, water bought for resale, supplies, inventories, equipment
 *  under the capital limit, rents, repairs and maintenance, postage, printing, fees. */
const OPERATIONS =
  /(Electricity|RenewableElectricity|Raw Water|Water$|Sewer Service|Gas$|Gasoline|Diesel|Liquid Petro|Comprssd Natural Gas|Petroleum|Petro Equip|Fuel|Oil and Lubricants|Inventor|Invent-|Stores|Chemicals|Granular Actv Carbon|GAC Regeneration|Arsenic|Ice|Food|Supplies|Supply|Supp$|Supp |Materials?|Material\/Supply|Parts|Tools|Tires|Clothing|Equip|Eq<Cap|<Cap L|Cap Lmt|Signage|Locks|Fencing|Fence Rental|Valves|Pumps|Copper|Cement|Dirt\/Fill|Containers|Ammunition|Ammo|Badging|Printed Forms|Books?|Library|Rent|Lease|Rental|Repair|Maint|Mnt|Cleaning|Custodial|Washing|Pest Control|Landscpe|Painting|Plumbing|HVAC|Electrical|Elevator|Elev\/|Odor Control|Sludge|Waste|Disposal|Landfill|Tipping Fee|Green Organics|Recycl|Towing|Teleph|Telecom|Cellular|Pager|Long Distance|Data Communication|Cable TV|Fiber Optic|Postage|Pre-Sort Mail|Print|Copier|Photocopy|Photo|Freight|Frght|Shipping|Banking Services|Bank Srv|Permit Fees|Govt Fees|County Recorder Fees|Taxes|Use Tax|Restocking Fees|Audio Visual|Art Exhibit|Merc Pur-Resale|Pur for Resale|Cost of Fuel Sales|Golf|Recreation|Kennel|Animals|Air Cond|Irrigation|Playgrnd|Pool|Grease|Housing Appliances|Low Value Assets|Rebuilt Parts|Used Veh|Fleet|Make-Rdy|Mke-Rdy|Mod\/Make|Fiber|Moving|Parking|Advertise-Legal|Agricult|Security Commodities|Sec Sys|Emerg Sys|Term Info|PRCS|A\/F Monitr|Grnd Trans|Airfield|Brrcade|Shoring|Other Commodities|Comp Material|K-9|Police Pers|CPR Training|CDA Accreditation|Svc to Maint|Mat to Main|Equip Refurb|Industrial|Utility|Chilled Wtr|Safety\/Environ|Warranty Return|Spply|Utilities|Lights?|Street Lighting|Storm|Traffic|Stores Freight|Wtr Trans|Booster|WTP|Operations|Operatio)/;

export const PHX_CATEGORY_RULES: readonly CategoryRule[] = [
  {
    id: "phx-debt",
    category: "debt_payments",
    when: { name: DEBT },
    note: "Bond, lease-purchase (City Improvement Corporation) and loan principal and interest paid to trustees and paying agents, refunding escrows, arbitrage rebates, reserves and trustee fees",
  },
  {
    id: "phx-fiscal-agent-housing",
    category: "aid_to_individuals",
    when: { name: /^Cash-Fiscal Agents$/, agency: /^Housing$/ },
    note: "Housing Department payments to the Housing Choice Voucher administrator acting as fiscal agent, passed on as housing assistance payments to landlords for tenants",
  },
  {
    id: "phx-fiscal-agent-debt",
    category: "debt_payments",
    when: { name: /^Cash-Fiscal Agents$/ },
    note: "Payments to bond trustees and paying agents (US Bank, Bank of New York Mellon) recorded as Cash-Fiscal Agents",
  },
  {
    id: "phx-medicaid-safety-net",
    category: "medical_care",
    when: { name: /^SCNP Payments$/ },
    note: "Safety Net Care Pool payments to AHCCCS (Arizona's Medicaid agency) and the State, which fund hospital care",
  },
  {
    id: "phx-insurance",
    category: "insurance_and_claims",
    when: { name: INSURANCE },
    note: "Insurance premiums, self-insurance (liability, auto, workers' compensation), employee health, dental, life, disability and flexible spending plans, and counseling benefits",
  },
  {
    id: "phx-pensions",
    category: "pensions",
    when: { name: /^Pens Contrib/ },
    note: "Pension contributions paid by check",
  },
  {
    id: "phx-settlements",
    category: "other",
    when: { name: SETTLEMENTS },
    note: "Settlements, court awards, damage claims and liquidated damages",
  },
  {
    id: "phx-grants-people",
    category: "aid_to_individuals",
    when: { name: GRANTS, payeeType: PERSON },
    note: "Grant and subsidy accounts paid to people or withheld payees",
  },
  {
    id: "phx-grants-schools",
    category: "aid_to_schools",
    when: { name: GRANTS, program: SCHOOL },
    note: "Grant and subsidy accounts paid to school districts",
  },
  {
    id: "phx-grants-governments",
    category: "aid_to_local_governments",
    when: { name: GRANTS, program: PUBLIC_BODY },
    note: "Grants, subsidies and cost shares paid to other governments and the regional transit bodies (Valley Metro Rail, the Regional Public Transportation Authority, neighboring cities)",
  },
  {
    id: "phx-grants-governments-type",
    category: "aid_to_local_governments",
    when: { name: GRANTS, payeeType: GOVERNMENT },
    note: "Grants and subsidies paid to payees read as governments",
  },
  {
    id: "phx-grants-organizations",
    category: "grants_to_organizations",
    when: { name: GRANTS },
    note: "Grants, subsidies, delegate-agency and Community Development Block Grant payments to nonprofits and other organizations",
  },
  {
    id: "phx-aid-to-people",
    category: "aid_to_individuals",
    when: { name: AID_TO_PEOPLE },
    note: "Emergency, rent and utility assistance, Section 8 payments, relocation benefits, rebates and weatherization paid for residents",
  },
  {
    id: "phx-contracts-schools",
    category: "aid_to_schools",
    when: { name: /^(Spec Contractual Svc)$/, agency: /^Human Services$/, program: SCHOOL },
    note: "Human Services contracts with school districts (early childhood education)",
  },
  {
    id: "phx-capital",
    category: "construction",
    when: { name: CAPITAL },
    note: "Construction contracts (construction manager at risk, job order, design-build, design-bid-build), land, easements, buildings, vehicles and capital equipment",
  },
  {
    id: "phx-contracts",
    category: "contractors_and_it",
    when: { name: CONTRACTS },
    note: "Contracted transit operations, professional, engineering, legal, IT, security, custodial and other contracted services",
  },
  {
    id: "phx-passed-on",
    category: "other",
    when: { name: PASSED_ON },
    note: "Money collected for others and passed on (court surcharges and trust money to the State and County), refunds of deposits, fees and taxes, and unclaimed property",
  },
  {
    id: "phx-clearing",
    category: "other",
    when: { name: CLEARING },
    note: "Balance-sheet and clearing accounts (warrants and accounts payable, goods-receipt clearing, imprest and change funds) and items named Miscellaneous or Other",
  },
  {
    id: "phx-pay-related",
    category: "agency_operations",
    when: { name: PAY },
    note: "Employer payroll taxes, allowances, reimbursements, travel, training and memberships (never shown by person)",
  },
  {
    id: "phx-operations",
    category: "agency_operations",
    when: { name: OPERATIONS },
    note: "Utilities, fuel, raw water, chemicals, supplies, inventories, equipment under the capital limit, rents, repairs and maintenance, postage, printing and fees",
  },
];
