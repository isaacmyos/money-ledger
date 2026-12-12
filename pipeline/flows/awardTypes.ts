import type { AwardType } from "../../schema/flows.ts";

/** USAspending award type codes behind each flow type. Contracts are definitive contracts and purchase orders; IDVs carry no dollars of their own (their orders do). */
export const AWARD_TYPE_CODES: Record<AwardType, string[]> = {
  grants: ["02", "03", "04", "05"], // block, formula, project and cooperative agreement grants
  direct_payments: ["06", "10"], // direct payments for specified use; direct payments with unrestricted use
  loans: ["07", "08"], // direct loans; guaranteed or insured loans
  contracts: ["A", "B", "C", "D"], // BPA calls, purchase orders, delivery orders, definitive contracts
  other_financial_assistance: ["09", "11"], // insurance; other financial assistance
};

/** Recipient business-category tags USAspending derives from SAM business types. Each government tag excludes the others, which `government` checks at run time. */
export const GOVERNMENT_TAGS = {
  state_government: "regional_and_state_government",
  local_government: "local_government",
  tribal_government: "indian_native_american_tribal_government",
  territory_government: "us_territory_or_possession",
  regional_organization: "regional_organization",
  authorities_and_commissions: "authorities_and_commissions",
} as const;
export const ALL_GOVERNMENT_TAG = "government";
export const PUBLIC_HIGHER_ED_TAG = "public_institution_of_higher_education";
