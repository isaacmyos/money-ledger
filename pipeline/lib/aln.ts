// Assistance Listing (ALN) titles for display. A few official titles say more about the listing's
// history than about the program, and read oddly outside it: 14.228 ends "in Hawaii" on every
// state's and city's page (QA cities-a P3, cities-b). Both the flows and the findings pipelines
// show programs by these names; the official title stays in the receipt.

export const ALN_DISPLAY_TITLES: Readonly<Record<string, string>> = {
  "14.228": "Community Development Block Grants, state program for smaller communities",
};

/** The title to show for an Assistance Listing, given its official title. */
export const alnDisplayTitle = (aln: string, official: string): string =>
  ALN_DISPLAY_TITLES[aln] ?? official.replace(/\s+/g, " ").trim();
