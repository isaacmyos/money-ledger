// Every fact table of the bulk export, in the order the bundle lists them.
import type { Extractor } from "../emit.ts";
import { auditorReports, findings, subrecipients } from "./audits.ts";
import { budgetExecution, budgets } from "./budgets.ts";
import {
  checkbookGrantPayments,
  checkbookPayees,
  checkbookPayerPayee,
  checkbooks,
} from "./checkbooks.ts";
import { census, cities, federal } from "./finance.ts";
import { flows } from "./flows.ts";
import { grantsCheckbook, grantsPortals, grantsSubawards } from "./grants.ts";
import { local } from "./local.ts";
import { agencies, gaps, inventory, transparencyEvidence } from "./meta.ts";
import { payroll } from "./payroll.ts";
import { pensions, prices, workforce } from "./people.ts";
import { capital, contracts, taxBreaks } from "./plans.ts";

export const EXTRACTORS: readonly Extractor[] = [
  census,
  cities,
  federal,
  flows,
  prices,
  pensions,
  workforce,
  payroll,
  local,
  budgets,
  budgetExecution,
  checkbooks,
  checkbookPayees,
  checkbookPayerPayee,
  checkbookGrantPayments,
  grantsCheckbook,
  grantsSubawards,
  grantsPortals,
  contracts,
  capital,
  taxBreaks,
  findings,
  subrecipients,
  auditorReports,
  agencies,
  gaps,
  inventory,
  transparencyEvidence,
];
