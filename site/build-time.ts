// The build's time budget, per page. The site grew from about 170 pages to over 9,600 (December
// 2026), so a fixed number of seconds stopped meaning anything: the budget is now milliseconds per
// page, which stays meaningful as places are added. CI's 2-core runner built 9,668 pages in 15.8 s
// (1.6 ms a page) on December 16; a regression like review M23 (a number formatter rebuilt per
// call, which doubled the time) shows up as a page rate over the target.
//
// Time is a guard for regressions, never for publishing: past the target the build warns, and in
// GitHub Actions the warning is an annotation on the run, so CI reports it without turning red. A
// run that asks for it (ML_STRICT_BUILD_TIME=1, e.g. locally on a quiet machine) fails past the
// limit. Drawing link-preview images that aren't cached yet is left out (it depends on the cache).

/** Past this many milliseconds a page, the build warns (and CI annotates the run). */
export const BUILD_TARGET_MS_PER_PAGE = 2.5;
/** Past this many milliseconds a page, a run with ML_STRICT_BUILD_TIME=1 fails. */
export const BUILD_LIMIT_MS_PER_PAGE = 4;

type Env = Readonly<Record<string, string | undefined>>;

export interface BuildTimeReport {
  /** The time and page rate in words, for the log and CI's run summary. */
  summary: string;
  /** Over the target: the warning to print. */
  warning: string | null;
  /** Over the limit with ML_STRICT_BUILD_TIME=1: the error to fail with. */
  error: string | null;
}

/** `ms` is the build's time without drawing preview images; `pages` the pages written. */
export function buildTimeReport(ms: number, pages: number, env: Env): BuildTimeReport {
  const rate = ms / Math.max(pages, 1);
  const seconds = (ms / 1000).toFixed(2);
  const summary = `${pages} pages in ${seconds} s without drawing preview images: ${rate.toFixed(2)} ms a page (target ${BUILD_TARGET_MS_PER_PAGE} ms)`;
  const over = (limit: number) =>
    `the build took ${rate.toFixed(2)} ms a page (${pages} pages in ${seconds} s), over the ${limit} ms ${limit === BUILD_LIMIT_MS_PER_PAGE ? "limit" : "target"} (site/build-time.ts)`;
  const error =
    env["ML_STRICT_BUILD_TIME"] === "1" && rate > BUILD_LIMIT_MS_PER_PAGE
      ? `The build is too slow: ${over(BUILD_LIMIT_MS_PER_PAGE)}`
      : null;
  const warning =
    error === null && rate > BUILD_TARGET_MS_PER_PAGE
      ? `Warning: ${over(BUILD_TARGET_MS_PER_PAGE)}`
      : null;
  return { summary, warning, error };
}

/** The lines to print: in GitHub Actions a warning is also a workflow annotation. */
export function buildTimeLines(report: BuildTimeReport, env: Env): string[] {
  if (report.warning === null) return [];
  if (env["GITHUB_ACTIONS"] !== "true") return [report.warning];
  return [
    report.warning,
    `::warning title=Build time::${report.warning.replace(/^Warning: /, "")}`,
  ];
}
