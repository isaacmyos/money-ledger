// The accessibility check every page test runs: axe with the WCAG 2.2 AA rules. Each problem
// names the rule, how many elements break it, and the first few elements with axe's reason, so a
// failure on GitHub's runner says where to look without a rerun.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

export const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export async function axeProblems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return violations.map((v) => {
    const where = v.nodes
      .slice(0, 3)
      .map((n) => `${n.target.join(" ")}: ${(n.failureSummary ?? "").replace(/\s+/g, " ").trim()}`)
      .join("; ");
    return `${v.id}: ${v.nodes.length} × ${v.help} (${where})`;
  });
}
