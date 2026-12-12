// Federal agency names by Assistance Listing (ALN) prefix, the two digits before the dot.
// From SAM.gov Assistance Listings, where each prefix belongs to one awarding agency.
const AGENCIES: Readonly<Record<string, string>> = {
  "10": "U.S. Department of Agriculture",
  "11": "U.S. Department of Commerce",
  "12": "U.S. Department of Defense",
  "14": "U.S. Department of Housing and Urban Development",
  "15": "U.S. Department of the Interior",
  "16": "U.S. Department of Justice",
  "17": "U.S. Department of Labor",
  "19": "U.S. Department of State",
  "20": "U.S. Department of Transportation",
  "21": "U.S. Department of the Treasury",
  "23": "Appalachian Regional Commission",
  "30": "Equal Employment Opportunity Commission",
  "32": "Federal Communications Commission",
  "39": "General Services Administration",
  "42": "Library of Congress",
  "43": "National Aeronautics and Space Administration",
  "44": "National Credit Union Administration",
  "45": "National Foundation on the Arts and the Humanities",
  "47": "National Science Foundation",
  "54": "Office of the Director of National Intelligence",
  "59": "Small Business Administration",
  "60": "Smithsonian Institution",
  "64": "U.S. Department of Veterans Affairs",
  "66": "Environmental Protection Agency",
  "77": "Nuclear Regulatory Commission",
  "81": "U.S. Department of Energy",
  "84": "U.S. Department of Education",
  "85": "Scholarship and fellowship foundations",
  "87": "Gulf Coast Ecosystem Restoration Council",
  "89": "National Archives and Records Administration",
  "90": "Regional commissions and other independent agencies",
  "93": "U.S. Department of Health and Human Services",
  "94": "AmeriCorps",
  "96": "Social Security Administration",
  "97": "U.S. Department of Homeland Security",
  "95": "Executive Office of the President",
  "98": "U.S. Agency for International Development",
  "99": "Miscellaneous federal programs",
};

// "00" is what filers enter when an award has no Assistance Listing number.
export const agencyName = (prefix: string): string =>
  AGENCIES[prefix] ??
  (prefix === "00"
    ? "Federal agency not identified in the filing"
    : `Federal agency (Assistance Listing prefix ${prefix})`);
