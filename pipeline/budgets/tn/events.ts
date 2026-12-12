// Dated steps of each Tennessee budget, from the Governor's press releases on www.tn.gov: the State
// of the State address, where the Governor presents the recommended budget (the release says the
// proposed budget is posted), and the release on the budget's passage or the close of the
// legislative session, used only where it dates the passage. The General Assembly's bill histories
// (capitol.tn.gov) are not read: its robots.txt disallows every agent but a few search engines.
import type { BudgetEvent } from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import type { DocumentSpec, PlaceContext } from "../lib/place.ts";

const GOV = "Office of the Governor of Tennessee";
const TERMS =
  "Public record published by the State of Tennessee; no license stated, reused as a public record with attribution";

interface Release {
  /** The fiscal year the step belongs to. */
  fy: number;
  /** The release's path under https://www.tn.gov/governor/news/ (without .html). */
  path: string;
  /** The release's headline, as printed. */
  title: string;
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  quote: string;
}

const LIST: Release[] = [
  {
    fy: 2021,
    path: "2020/2/3/gov--bill-lee-delivers-2020-state-of-the-state-address",
    title: "Gov. Bill Lee Delivers 2020 State of the State Address",
    kind: "proposed_released",
    date: "2020-02-03",
    label:
      "The Governor presents his recommended budget for 2020-2021 in the State of the State address; F&A posts it",
    quote: "The proposed budget is available on the Department of Finance & Administration website",
  },
  {
    fy: 2022,
    path: "2021/2/8/gov--bill-lee-delivers-2021-state-of-the-state-address",
    title: "Gov. Bill Lee Delivers 2021 State of the State Address",
    kind: "proposed_released",
    date: "2021-02-08",
    label:
      "The Governor presents his recommended budget for 2021-2022 in the State of the State address",
    quote: "presented budget and legislative priorities to a joint session of the General Assembly",
  },
  {
    fy: 2022,
    path: "2021/4/29/gov--lee-announces-passage-of-fiscal-year-2021-2022-budget-",
    title: "Gov. Lee Announces Passage of Fiscal Year 2021-2022 Budget",
    kind: "adopted",
    date: "2021-04",
    label:
      "The General Assembly passes the 2021-2022 budget (the Governor announces the passage on April 29, 2021, without its day)",
    quote: "announced the Fiscal Year 2021-2022 budget has passed through the General Assembly",
  },
  {
    fy: 2023,
    path: "2022/4/29/gov--lee-passes-full--america-at-its-best--agenda",
    title: "Gov. Lee Passes Full ‘America At Its Best’ Agenda",
    kind: "adopted",
    date: "2022-04",
    label:
      "The General Assembly passes the 2022-2023 budget (reported in the Governor's release of April 29, 2022 on the close of the session, without its day)",
    quote:
      "marked the close of the 2022 legislative session, which includes the passage of his $52.8 billion budget",
  },
  {
    fy: 2024,
    path: "2023/2/6/gov-lee-delivers-2023-state-of-the-state-address-tennessee--leading-the-nation",
    title: "Gov. Lee Delivers 2023 State of the State Address – ‘Tennessee: Leading the Nation’",
    kind: "proposed_released",
    date: "2023-02-06",
    label:
      "The Governor presents his recommended budget for 2023-2024 in the State of the State address",
    quote:
      "presented budget and legislative priorities for the upcoming year to a joint session of the General Assembly",
  },
  {
    fy: 2024,
    path: "2023/4/23/gov--lee-s-full--tennessee--leading-the-nation--agenda-passes",
    title: "Gov. Lee’s Full ‘Tennessee: Leading the Nation’ Agenda Passes",
    kind: "adopted",
    date: "2023-04",
    label:
      "The General Assembly passes the 2023-2024 budget (reported in the Governor's release of April 23, 2023 on the close of the session, without its day)",
    quote:
      "marked the close of the 2023 legislative session, which includes the successful passage of his $56.2 billion budget",
  },
  {
    fy: 2025,
    path: "2024/2/5/gov--lee-delivers-2024-state-of-the-state-address",
    title: "Gov. Lee Delivers 2024 State of the State Address",
    kind: "proposed_released",
    date: "2024-02-05",
    label:
      "The Governor presents his recommended budget for 2024-2025 in the State of the State address",
    quote:
      "presented budget and legislative priorities for the upcoming year to a joint session of the General Assembly",
  },
  {
    fy: 2025,
    path: "2024/4/25/gov--lee-marks-the-close-of-the-2024-legislative-session",
    title: "Gov. Lee Marks the Close of the 2024 Legislative Session",
    kind: "adopted",
    date: "2024-04",
    label:
      "The General Assembly passes the 2024-2025 budget (reported in the Governor's release of April 25, 2024 on the close of the session, without its day)",
    quote:
      "marked the close of the 2024 legislative session, which includes the successful passage of his $52.8 billion budget",
  },
  {
    fy: 2026,
    path: "2025/2/10/gov--lee-delivers-2025-state-of-the-state-address",
    title: "Gov. Lee Delivers 2025 State of the State Address",
    kind: "proposed_released",
    date: "2025-02-10",
    label:
      "The Governor presents his recommended budget for 2025-2026 in the State of the State address",
    quote:
      "presented budget and legislative priorities for the upcoming year to a joint session of the General Assembly",
  },
  {
    fy: 2026,
    path: "2025/4/22/gov--lee-marks-the-close-of-the-2025-legislative-session--applauds-passage-of--tennessee-innovates--agenda",
    title:
      "Gov. Lee Marks the Close of the 2025 Legislative Session, Applauds Passage of “Tennessee Innovates” Agenda",
    kind: "adopted",
    date: "2025-04",
    label:
      "The General Assembly passes the 2025-2026 budget (reported in the Governor's release of April 22, 2025 on the close of the session, without its day)",
    quote:
      "marked the close of the 2025 legislative session, which includes the successful passage of his $59.5 billion budget",
  },
  {
    fy: 2027,
    path: "2026/2/2/gov-lee-delivers-2026-state-of-the-state-address",
    title: "Gov. Lee Delivers 2026 State of the State Address",
    kind: "proposed_released",
    date: "2026-02-02",
    label:
      "The Governor presents his recommended budget for 2026-2027 in the State of the State address",
    quote:
      "presented budget and legislative priorities for the upcoming year to a joint session of the General Assembly",
  },
  {
    fy: 2027,
    path: "2026/4/23/gov--lee-marks-the-close-of-the-2026-legislative-session",
    title: "Gov. Lee Marks the Close of the 2026 Legislative Session",
    kind: "adopted",
    date: "2026-04",
    label:
      "The General Assembly passes the 2026-2027 budget (reported in the Governor's release of April 23, 2026 on the close of the session, without its day)",
    quote:
      "marked the close of his final legislative session, which includes the successful passage of his $58.3 billion budget",
  },
];

/** "2020/2/3/..." -> "release-2020-02-03", the release's id and cached file name. */
const docIdOf = (r: Release) => {
  const [y, m, d] = r.path.split("/");
  return `release-${y}-${(m ?? "").padStart(2, "0")}-${(d ?? "").padStart(2, "0")}`;
};

export const RELEASES: DocumentSpec[] = LIST.map((r) => ({
  id: docIdOf(r),
  title: r.title,
  publisher: GOV,
  url: `https://www.tn.gov/governor/news/${r.path}.html`,
  format: "html",
  file: `${docIdOf(r)}.html`,
  coversYear: r.fy,
  terms: TERMS,
}));

export const EVENTS: Record<number, ((ctx: PlaceContext) => BudgetEvent)[]> = {};
for (const r of LIST)
  (EVENTS[r.fy] ??= []).push((ctx) =>
    quotedEvent(ctx, {
      kind: r.kind,
      date: r.date,
      label: r.label,
      status: "held",
      receipt: {
        doc: docIdOf(r),
        page: null,
        pageLabel: "press release",
        table: r.title,
        row: null,
        column: null,
        quote: r.quote,
      },
    }),
  );
