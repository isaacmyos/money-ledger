// The license each row carries: its source's, read from the receipt's `terms`, and for the files
// DATA-LICENSE.md names (built from a licensed source, or derived from such a file), that file's
// license. The stricter of the two wins, so a derived file never carries less than its source.
import { LICENSE_CLASSES, type LicenseClass } from "./columns.ts";

export interface License {
  /** "CC BY-NC-SA 3.0 US", "Public domain", "Public record (no license stated)". */
  name: string;
  class: LicenseClass;
}

const rank = (c: LicenseClass): number => LICENSE_CLASSES.indexOf(c);

/** The stricter of two licenses (a tie keeps the first, the source's own). */
export function stricter(a: License, b: License): License {
  return rank(b.class) > rank(a.class) ? b : a;
}

export const COMPILED: License = { name: "CC BY 4.0", class: "attribution" };

/**
 * Reads a receipt's `terms`. Terms that open with "No license" name other licenses only to say
 * this dataset lacks one (Vermont's other compensation datasets carry the ODbL, this one doesn't),
 * so they are read as a public record before any license is looked for.
 */
export function licenseOfTerms(terms: string): License {
  const t = terms.trim();
  if (/NonCommercial-NoDerivs|BY-NC-ND|NonCommercial-NoDerivatives/i.test(t))
    return { name: "CC BY-NC-ND 3.0", class: "noncommercial_no_derivatives" };
  if (/NonCommercial-ShareAlike|BY-NC-SA/i.test(t))
    return t.includes("4.0")
      ? { name: "CC BY-NC-SA 4.0", class: "noncommercial" }
      : { name: "CC BY-NC-SA 3.0 US", class: "noncommercial" };
  if (/^No license/i.test(t))
    return { name: "Public record (no license stated)", class: "public_record" };
  if (/Open Database License|\bODbL\b/.test(t)) return { name: "ODbL 1.0", class: "share_alike" };
  if (/PDDL|Public Domain Dedication/i.test(t))
    return { name: "PDDL 1.0 (public domain)", class: "public_domain" };
  if (/^Public domain|Public Domain U\.?S\.? Government|^Public domain/i.test(t))
    return { name: "Public domain", class: "public_domain" };
  if (/ODC-By|Open Data Commons Attribution/i.test(t))
    return { name: "ODC-By 1.0", class: "attribution" };
  if (/CC BY 4\.0|Creative Commons Attribution 4\.0/i.test(t))
    return { name: "CC BY 4.0", class: "attribution" };
  if (/Creative Commons Attribution/i.test(t)) return { name: "CC BY", class: "attribution" };
  if (/public domain/i.test(t) && !/not .{0,20}public domain/i.test(t))
    return { name: "Public domain", class: "public_domain" };
  if (/terms of use|terms and conditions|binds? by use|agrees? to|accepted/i.test(t))
    return { name: "Terms of use (no license)", class: "terms_of_use" };
  return { name: "Public record (no license stated)", class: "public_record" };
}

const MESA: License = { name: "CC BY-NC-SA 3.0 US", class: "noncommercial" };
const CHARLOTTE: License = { name: "CC BY-NC-SA 4.0", class: "noncommercial" };
const VERMONT: License = { name: "ODbL 1.0", class: "share_alike" };
const OKLAHOMA_BOOKS: License = { name: "CC BY-NC-ND 3.0", class: "noncommercial_no_derivatives" };

/**
 * Files that carry a license of their own (DATA-LICENSE.md, data/checkbooks/LICENSES.md), and
 * the files derived from them: a payee ledger and grant rows are the checkbook's rows, and an
 * agency crosswalk is built from the checkbook, budget and payroll names of its place. A grants
 * file's checkbook feeder is its checkbook's grant rows, so those rows name that file as the one
 * they derive from (grants.ts); its subawards and portals don't come from the checkbook.
 */
const FILE_LICENSES: readonly (readonly [RegExp, License])[] = [
  [/^data\/checkbooks\/(payees\/|grants\/)?0446000\.json$/, MESA],
  [/^data\/payroll\/0446000\.json$/, MESA],
  [/^data\/capital\/0446000\.json$/, MESA],
  [/^data\/budgets\/0446000\/execution\.json$/, MESA],
  [/^data\/agencies\/0446000\.json$/, MESA],
  [/^data\/payroll\/3712000\.json$/, CHARLOTTE],
  [/^data\/agencies\/3712000\.json$/, CHARLOTTE],
  [/^data\/checkbooks\/(payees\/|grants\/)?50\.json$/, VERMONT],
  [/^data\/payroll\/50\.json$/, VERMONT],
  [/^data\/agencies\/50\.json$/, VERMONT],
  [/^data\/budgets\/40\/fy[\d-]+\.json$/, OKLAHOMA_BOOKS],
  [/^data\/agencies\/40\.json$/, OKLAHOMA_BOOKS],
];

/** The license a file carries itself, or null when its rows carry their sources' only. */
export function fileLicense(dataFile: string): License | null {
  for (const [pattern, license] of FILE_LICENSES) if (pattern.test(dataFile)) return license;
  return null;
}
