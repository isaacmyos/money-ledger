// Charleston's spend categories (the "Spend Category" column of the Spending Transparency Report,
// which the page calls "Object", "the budgetary account used to pay for the transaction") mapped
// onto the shared "what they bought" categories. The report prints the category's name only, with
// no number, so the name is used as the code. Payroll liabilities ("... Payable") are amounts
// withheld from pay or owed with it and sent on: retirement contributions to the South Carolina
// Retirement System, federal and state income taxes, deferred compensation and insurance.
// Rules were checked by hand against each category's largest payees and cost centers in 2025
// (run.ts --rules prints dollars by rule and category).
//
// Each row passed to the rules: code and name (the spend category; "(none)" when blank), agency
// (the cost center), program (the payee's name as published, used only to match the patterns
// below; never published) and payeeType ("person", "government", "organization" or "unknown",
// from lib/privacy.ts).
import type { CategoryRule } from "../lib/category-map.ts";

/** Exact spend category names, as a rule condition. */
const names = (...list: string[]) => new RegExp(`^(?:${list.map(escape).join("|")})$`);
function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export const CHS_CATEGORY_RULES: readonly CategoryRule[] = [
  // Pensions: employer contributions and employee withholdings sent to the South Carolina
  // Retirement System and the Police Officers Retirement System, service purchases and loans.
  {
    id: "chs-retirement-system",
    category: "pensions",
    when: {
      name: names(
        "Employer State Retirement & Life Payable",
        "PORS Retirement Payable",
        "SCRS Retirement Payable",
        "PEBA Additional Service Purchase Payable",
        "Retirement Loan Payable",
      ),
    },
    note: "Contributions, service purchases and loan repayments sent to the South Carolina Retirement System (SCRS) and the Police Officers Retirement System (PORS), administered by PEBA",
  },

  // Insurance and claims.
  {
    id: "chs-retiree-health-trust",
    category: "insurance_and_claims",
    when: { name: names("OPEB Contributions") },
    note: "Contribution to the South Carolina Other Retirement Benefits Employer Trust, for retiree health benefits",
  },
  {
    id: "chs-employee-benefits",
    category: "insurance_and_claims",
    when: {
      name: names(
        "Healthcare",
        "Life & Illness Insurance Payable",
        "Flex & Health Savings Payable",
        "Disability Insurance",
        "Employee Life Insurance",
        "Unemployment Compensation",
      ),
    },
    note: "The employee health plan's administrator and premiums, health savings and flexible spending deposits, life, illness and disability insurance, and unemployment compensation",
  },
  {
    id: "chs-insurance",
    category: "insurance_and_claims",
    when: {
      name: names(
        "Worker's Compensation",
        "Autos & Trucks Insurance",
        "Aircraft Insurance",
        "Cyber Insurance",
        "Crime Policy Insurance",
        "Property Damage & Contents Insurance",
        "Tort Insurance",
        "Insurance",
      ),
    },
    note: "Workers' compensation and the City's property, vehicle, aircraft, cyber, crime and tort insurance",
  },

  // Payroll withholdings passed on: counted, never by person.
  {
    id: "chs-payroll-withholdings",
    category: "agency_operations",
    when: {
      name: names(
        "Federal Taxes Payable",
        "State Taxes Payable",
        "Other Retirement Benefits Payable",
      ),
    },
    note: "Federal and state income taxes and FICA withheld from pay and sent to the Internal Revenue Service and the South Carolina Department of Revenue, and deferred compensation sent to the plan administrator",
  },

  // Debt.
  {
    id: "chs-debt",
    category: "debt_payments",
    when: { name: names("Principal Payment", "Interest Expense", "Bond Issuance Cost") },
    note: "Principal and interest on bonds, notes and installment purchases, and bond issuance costs",
  },

  // Capital outlay and contracted construction.
  {
    id: "chs-capital",
    category: "construction",
    when: {
      name: names(
        "Capital Construction Services",
        "Capital Engineering Services",
        "Capital Professional Services",
        "Capital Inspection Services",
        "Capital Automotive Equipment",
        "Capital Equipment (Machines)",
        "Capital Computer Equipment",
        "Capital Furniture & Fixtures",
        "Capital Software",
        "Capital Printing",
        "Property Acquisition",
        "Non Capital Construction Services",
      ),
    },
    note: "Capital construction, engineering, inspection and professional services, vehicles, machines, computers, furniture and software bought as capital assets, land, and contracted construction work not capitalized (drainage lining and repair, check valves)",
  },

  // Money passed on to other governments.
  {
    id: "chs-psd-pass-through",
    category: "aid_to_local_governments",
    when: { name: names("James Island PSD Spend") },
    note: "Money the City collects for the James Island Public Service District and passes on to it",
  },
  {
    id: "chs-cooperative-government",
    category: "aid_to_local_governments",
    when: { name: names("Cooperative Agreements"), payeeType: /^government$/ },
    note: "Payments to other public bodies under cooperative agreements (the regional transit authority's DASH service)",
  },

  // Grants and contributions to organizations.
  {
    id: "chs-grants",
    category: "grants_to_organizations",
    when: {
      name: names("Donations to Non Profits", "Contribution Expense", "Cooperative Agreements"),
    },
    note: "Contributions to nonprofits and other organizations: the convention and visitors bureau's share of accommodations tax, housing and community development subrecipients, museums and senior centers under cooperative agreements",
  },

  // Contracted and professional services.
  {
    id: "chs-contracted-services",
    category: "contractors_and_it",
    when: {
      name: names(
        "Non Capital Professional & Contractual Services",
        "Non Capital Architectural & Engineering Services",
        "Legal Services",
        "Studies",
        "Agency Temporaries",
        "Background Checks & Drug Tests",
        "Non Capital Printing Services",
        "Graphic Design",
        "Photography Services",
        "Counseling Service",
        "Property Appraisals",
        "Commission Sales",
        "Management Fees",
        "Animal Waste Management",
        "Artistic Performers Fees",
        "Grant Match",
        "Non Capital Software",
        "Investigation Expenses",
      ),
    },
    note: "Professional, contractual, engineering, legal and IT services, studies, temporary staff, background checks, printing and design, appraisals, the City Market manager's sales commission, contracted animal waste removal, performers, and vendors paid as a grant's local match",
  },

  // Refunds, deposits, claims and money passed on: in the totals, not purchases.
  {
    id: "chs-refunds-deposits",
    category: "other",
    when: {
      name: names(
        "Refunds",
        "Recreation Refunds",
        "Special Events Deposits",
        "Parking Meter Bags Deposit",
        "Restitution Spend",
        "Due From Third Party",
        "Cash Clearing Account Spend",
      ),
    },
    note: "Refunds of licenses, fees and deposits, restitution, amounts due from third parties, and an advance to the City Market's manager",
  },
  {
    id: "chs-claims",
    category: "other",
    when: { name: names("Miscellaneous Claims", "Mitigation Expense") },
    note: "Claims and tort settlements paid, and environmental mitigation",
  },
  {
    id: "chs-state-remittance",
    category: "other",
    when: { name: names("State Treasurer Remittance Spend") },
    note: "Court fines, fees and assessments the Municipal Court collects for the State and remits to the State Treasurer",
  },
  {
    id: "chs-no-category",
    category: "other",
    when: { name: /^\(none\)$/ },
    note: "Lines printed without a spend category",
  },

  // Running the City: utilities, rent, supplies, repairs, vehicles, fees.
  {
    id: "chs-utilities",
    category: "agency_operations",
    when: {
      name: names(
        "Street Lights(Electricity)",
        "Electricity",
        "Water",
        "Telephone",
        "Mobile Phones",
        "Stormwater Utility Fees",
        "Heating & Fuel Oil",
        "Radio Usage Fees",
      ),
    },
    note: "Electricity, street lighting, water, stormwater fees, telephones, heating oil and radio system fees",
  },
  {
    id: "chs-rent-leases",
    category: "agency_operations",
    when: {
      name: names(
        "Rent Expense",
        "Equipment Rentals/Leases",
        "Vendor Leases",
        "Prepaid Expenses",
        "Association & Regime Fees",
      ),
    },
    note: "Office and building rent, equipment rentals and leases, copier leases, rent and subscriptions paid ahead, and condominium regime fees",
  },
  {
    id: "chs-repairs-maintenance",
    category: "agency_operations",
    when: {
      name: names(
        "General Maintenance",
        "Vehicle Repairs",
        "Structural Repairs",
        "Equipment Repairs",
        "Emergency Repairs",
        "Playground Equipment Maintenance",
        "Fountain Maintenance",
        "Dock Maintenance",
        "Parking Garage Maintenance",
        "Tree Maintenance",
        "Sitework & Landscape Services",
      ),
    },
    note: "Repairs and maintenance of buildings, vehicles, equipment, playgrounds, fountains, docks, garages, trees and grounds",
  },
  {
    id: "chs-vehicles-fuel",
    category: "agency_operations",
    when: {
      name: names(
        "Gasoline & Fuel",
        "Tires & Tubes",
        "Oil & Lubricants",
        "New Car Supplies",
        "Parts Supplies",
      ),
    },
    note: "Fuel, tires, oil, parts and outfitting for City vehicles",
  },
  {
    id: "chs-supplies",
    category: "agency_operations",
    when: {
      name: /Supplies$|^Uniforms|Equipment$|Furniture$|^Small Hand Tools$|^Signs$|^Street Signs$|^Weapons$/,
    },
    note: "Supplies of every kind (office, cleaning, construction, electrical, medical, radio, safety, pool, hazardous materials, search and rescue), uniforms and protective clothing, small hand tools, non-capital equipment, furniture, signs and weapons",
  },
  {
    id: "chs-operations",
    category: "agency_operations",
    when: {
      name: names(
        "General Merchandise",
        "Food & Beverage",
        "Care of Animals",
        "Memberships, Dues & Pubs",
        "Municipal Memberships",
        "Advertising",
        "Special Events",
        "Bank Service Charges",
        "Employee Travel & Training",
        "Non Employee Travel & Training",
        "Councilmember Travel",
        "Professional Certifications",
        "Prevention Programs",
        "Taxes on City Owned Property",
        "Taxes",
        "Sales & Use Tax",
        "Employee Wellness Program",
        "Postage",
        "Postage Advance Spend",
        "Relocation Expenses",
        "Tickets, Licenses & Permits",
        "MUSC Parking Tickets",
        "Tournaments",
        "Employee Recognition",
        "Awards",
        "Plaques",
        "City Promotional Activities",
        "Day Camps",
        "Code Enforcement",
        "Decorations",
        "CARTA Passes",
        "Investigative Cash Spend",
        "Petty Cash Spend",
        "Test Materials",
        "Miscellaneous Expenses",
        "Donations Funded Expenditures",
        "Boards & Committees",
        "Tuition Reimbursement",
        "Juror's Costs",
        "Transportation Allowance",
        "Royalties",
        "Alcohol",
        "Court Filing Fees",
        "Parking Meter Bags",
        "Non-Cap Recreation Donated Equipment",
      ),
    },
    note: "Merchandise for resale, food, animal care, memberships, advertising, events, bank charges, travel and training, certifications, prevention programs, taxes and fees, postage, permits, recognition, camps and tournaments, transit passes, petty and investigative cash, juror and board costs, and other running costs",
  },
];
