// The findings pages' stylesheet: the design system's, the go-deeper link's and their own rules in
// findings.css (site/build.ts).
import { readFileSync } from "node:fs";

export const FINDINGS_CSS_PATH = "/findings.css";

export const findingsStyles = (): string =>
  readFileSync(new URL("./findings.css", import.meta.url), "utf8");
