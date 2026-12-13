// Names for Maine's departments and funds, keyed by the tidied printed label (lib/normalize.ts).
//
// The Governor's Part A prints departments in index order ("Education, Department of"; "Arts
// Commission, Maine") and OFPR's compilations in reading order ("DEPARTMENT OF EDUCATION"; "MAINE
// ARTS COMMISSION"). Each Part A name is mapped here to the reading-order name OFPR prints, so a
// department's proposed and enacted lines share a key. Where the two publishers name an agency
// differently, the judgment is noted. The printed label is always kept as `original`.

export const DEPARTMENT_ALIASES: Readonly<Record<string, string>> = {
  "Administrative and Financial Services, Department of":
    "Department of Administrative and Financial Services",
  "Agriculture, Conservation, and Forestry, Department of":
    "Department of Agriculture, Conservation and Forestry",
  "Arts Commission, Maine": "Maine Arts Commission",
  "Attorney General, Department of the": "Department of the Attorney General",
  // The State Auditor heads the Department of Audit; OFPR prints the department's name.
  "Auditor, Office of the State": "Department of Audit",
  "Blueberry Commission of Maine, Wild": "Wild Blueberry Commission of Maine",
  "Charter School Commission, Maine": "State Charter School Commission",
  "Children's Trust, Inc. (Board of the Maine)": "Board of the Maine Children's Trust Incorporated",
  "Community College System, Maine": "Board of Trustees of the Maine Community College System",
  // OFPR prints "CONNECTME AUTHORITY" (the authority's own spelling is ConnectMaine).
  "Connectme Authority": "ConnectMaine Authority",
  "Corrections, Department of": "Department of Corrections",
  "Cultural Affairs Council, Maine State": "Maine State Cultural Affairs Council",
  "Defense, Veterans and Emergency Management, Department of":
    "Department of Defense, Veterans and Emergency Management",
  "Development Foundation, Maine": "Maine Development Foundation",
  // Disability Rights Maine is the Disability Rights Center under its later name.
  "Disability Rights Center": "Disability Rights Maine",
  "Economic and Community Development, Department of":
    "Department of Economic and Community Development",
  "Education, Department of": "Department of Education",
  "Education, State Board of": "State Board of Education",
  "Energy Resources, Department of": "Department of Energy Resources",
  "Environmental Protection, Department of": "Department of Environmental Protection",
  "Ethics and Elections Practices, Commission on Governmental":
    "Commission on Governmental Ethics and Election Practices",
  "Fire Protection Services Commission, Maine": "Maine Fire Protection Services Commission",
  "Health Data Organization, Maine": "Maine Health Data Organization",
  "Health and Human Services, Department of": "Department of Health and Human Services",
  "Health and Human Services, Department of (Formerly BDS)":
    "Department of Health and Human Services (Formerly BDS)",
  "Health and Human Services, Department of (Formerly DHS)":
    "Department of Health and Human Services (Formerly DHS)",
  "DEPARTMENT OF HEALTH AND HUMAN SERVICES (Formerly DHS)":
    "Department of Health and Human Services (Formerly DHS)",
  "DEPARTMENT OF HEALTH AND HUMAN SERVICES (Formerly BDS)":
    "Department of Health and Human Services (Formerly BDS)",
  "Historic Preservation Commission, Maine": "Maine Historic Preservation Commission",
  "Historical Society, Maine": "Maine Historical Society",
  "Hospice Council, Maine": "Maine Hospice Council",
  "Housing Authority, Maine State": "Maine State Housing Authority",
  "Human Rights Commission, Maine": "Maine Human Rights Commission",
  "Humanities Council, Maine": "Maine Humanities Council",
  "Indian Tribal-State Commission, Maine": "Maine Indian Tribal-State Commission",
  "Indigent Legal Services, Maine Commission on": "Maine Commission on Indigent Legal Services",
  "Inland Fisheries and Wildlife, Department of": "Department of Inland Fisheries and Wildlife",
  "Labor, Department of": "Department of Labor",
  "Library, Maine State": "Maine State Library",
  // The Part A spells it "Retirment".
  "Maine Retirment Savings Board": "Maine Retirement Savings Board",
  "Maine State Cemetery Preservation Commission": "Maine Cemetery Preservation Commission",
  "Marine Resources, Department of": "Department of Marine Resources",
  "Maritime Academy, Maine": "Maine Maritime Academy",
  "Municipal Bond Bank, Maine": "Maine Municipal Bond Bank",
  "Museum, Maine State": "Maine State Museum",
  "Office of Affordable Health care": "Office of Affordable Health Care",
  "Perm Comm on the Status of Racial, Indigenous and Tribal Pop":
    "Permanent Commission on the Status of Racial, Indigenous and Tribal Populations",
  "Potato Board, Maine": "Maine Potato Board",
  "Professional and Financial Regulation, Department of":
    "Department of Professional and Financial Regulation",
  "Program Evaluation and Government Accountability, Office of":
    "Office of Program Evaluation and Government Accountability",
  "Property Tax Review, State Board of": "State Board of Property Tax Review",
  "Public Broadcasting Corporation, Maine": "Maine Public Broadcasting Corporation",
  "Public Defense Services, Maine Commission on": "Maine Commission on Public Defense Services",
  "Public Safety, Department of": "Department of Public Safety",
  "Retirement System, Maine Public Employees": "Maine Public Employees Retirement System",
  "Secretary of State, Department of the": "Department of the Secretary of State",
  "State House Preservation and Maintenance, Reserve Fund for":
    "Reserve Fund for State House Preservation and Maintenance",
  "Transportation, Department of": "Department of Transportation",
  "Treasurer of State, Office of": "Office of the Treasurer of State",
  "University of Maine System, Board of Trustees of the":
    "Board of Trustees of the University of Maine System",
};

/** OFPR's fund names, some cut short or abbreviated in its tables of contents. */
export const FUND_ALIASES: Readonly<Record<string, string>> = {
  "Postal,printing and Supply Fund": "Postal, Printing and Supply Fund",
  "Consolidated Emergency Communicatio": "Consolidated Emergency Communications Fund",
  "Maine Retirement Savings Program Enterprise Fu":
    "Maine Retirement Savings Program Enterprise Fund",
  "Firefight and Law Enf Hlth Ins":
    "Firefighters and Law Enforcement Officers Health Insurance Program Fund",
  "Competetive Skills Scholarship Fund": "Competitive Skills Scholarship Fund",
  "Workers Comp. Management Fund": "Workers' Compensation Management Fund",
  "Federal Expenditures Fund Arp Sfr": "Federal Expenditures Fund ARP SFR",
  "Federal Expenditures Fund Arp": "Federal Expenditures Fund ARP",
  "Federal Expenditures Fund Arra": "Federal Expenditures Fund ARRA",
  "Federal Block Grant Fund Arp": "Federal Block Grant Fund ARP",
  "Fleet Services Fund - Dot": "Fleet Services Fund - DOT",
};
