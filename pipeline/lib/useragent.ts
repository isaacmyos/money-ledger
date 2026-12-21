// One honest User-Agent for every request the pipelines make. Scheduled runs set
// MONEY_LEDGER_USER_AGENT (see .github/workflows/refresh.yml); local runs use the same default,
// so the sites we read from can always tell who is asking and where to write to us.
// site/repo.ts holds the repository's address for the site and the pipelines alike: it imports
// nothing, so reading it here pulls in no site code.
import { REPO_URL } from "../../site/repo.ts";
import { nonEmpty } from "../../shared/non-empty.ts";

export const DEFAULT_USER_AGENT = `EveryTaxDollarBot/1.0 (+${REPO_URL})`;

export function userAgent(env: NodeJS.ProcessEnv = process.env): string {
  return nonEmpty(env.MONEY_LEDGER_USER_AGENT?.trim()) ?? DEFAULT_USER_AGENT;
}

/** Request headers with the User-Agent set; extra headers win only for other names. */
export function requestHeaders(
  extra: Record<string, string> = {},
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return { ...extra, "user-agent": userAgent(env) };
}

/** FAC API key: the repository secret when provided, otherwise the public DEMO_KEY. */
export function facApiKey(env: NodeJS.ProcessEnv = process.env): string {
  return nonEmpty(env.FAC_API_KEY?.trim()) ?? "DEMO_KEY";
}
