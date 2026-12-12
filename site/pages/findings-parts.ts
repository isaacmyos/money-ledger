// The findings pages' stylesheet: the design system's plus their own rules in findings.css. Place
// pages use only the design system's, so the compact section's few rules live in ui/pages.css.
import { readFileSync } from "node:fs";

export const FINDINGS_CSS_PATH = "/findings.css";

export const findingsStyles = (): string =>
  readFileSync(new URL("./findings.css", import.meta.url), "utf8");
