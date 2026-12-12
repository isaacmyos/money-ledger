// The site's two typefaces, served from its own origin (CSP font-src 'self'): Inter for text and
// Inter Tight for figures and titles, as on the Minnesota and Minneapolis sites (redesign D2).
// Latin subsets from the Fontsource packages, pinned by the package tarball's and each file's
// SHA-256. site/ui/fonts-fetch.ts downloads and checks them into site/static/fonts/; the build
// copies them to /fonts/ and tests/ui/fonts.test.ts checks the committed files against this table.
//
// Inter Tight 700 is left out: no role uses it (titles and figures are 600), and the five files
// together would pass the 100 KB budget.

export interface FontPackage {
  name: string;
  version: string;
  /** SHA-256 of the npm tarball. */
  sha256: string;
}

export interface FontFile {
  /** Served as /fonts/<file>. */
  file: string;
  family: "Inter" | "Inter Tight";
  weight: 400 | 500 | 600;
  /** The file's path inside its package. */
  from: string;
  package: string;
  sha256: string;
  /** Preloaded on every page: the body face, the controls' face and the figures' face. */
  preload: boolean;
}

export const FONT_PACKAGES: readonly FontPackage[] = [
  {
    name: "@fontsource/inter",
    version: "5.2.8",
    sha256: "7004eee208371e46125e999c67b094ba47f3606b1983331c6f8e77b39a2f825c",
  },
  {
    name: "@fontsource/inter-tight",
    version: "5.2.7",
    sha256: "e837ec3e8f70d56979ab8b57b30274c43063ec951ef5ba14546c56115889a9ef",
  },
];

export const FONT_FILES: readonly FontFile[] = [
  {
    file: "Inter-400.woff2",
    family: "Inter",
    weight: 400,
    from: "files/inter-latin-400-normal.woff2",
    package: "@fontsource/inter",
    sha256: "8909904ab6c872eb994093482a88a28eca2cd95912d7b6fecd72103b0dc07edc",
    preload: true,
  },
  {
    file: "Inter-500.woff2",
    family: "Inter",
    weight: 500,
    from: "files/inter-latin-500-normal.woff2",
    package: "@fontsource/inter",
    sha256: "f3779f1efccc4bdcdf9c0a02ab95bf6bd092ed09c48c08cedc725889edd1d19f",
    // The nav, the tabs and the segmented controls are 500: preloaded too, or the swap shifts them.
    preload: true,
  },
  {
    file: "Inter-600.woff2",
    family: "Inter",
    weight: 600,
    from: "files/inter-latin-600-normal.woff2",
    package: "@fontsource/inter",
    sha256: "f9a06e79cd3a2a20951c0f0e28f66dd0e6d3fda73911d640a2125c8fcb78f21a",
    preload: false,
  },
  {
    file: "InterTight-600.woff2",
    family: "Inter Tight",
    weight: 600,
    from: "files/inter-tight-latin-600-normal.woff2",
    package: "@fontsource/inter-tight",
    sha256: "db1a039d03ed646ef6a899f9ff92bf2f6fe382a49f1b0992066e85caf88b5be9",
    preload: true,
  },
];

/** The latin subset Fontsource ships, as the faces declare it. */
const LATIN =
  "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";

/**
 * @font-face rules for every file, plus metric-matched fallback faces over Arial (or its metric
 * twin Liberation Sans), so swapping to the web font doesn't move the layout.
 */
export function fontFaces(): string {
  const faces = FONT_FILES.map(
    (f) => `@font-face {
  font-family: "${f.family}";
  font-style: normal;
  font-weight: ${f.weight};
  font-display: swap;
  src: url("/fonts/${f.file}") format("woff2");
  unicode-range: ${LATIN};
}`,
  );
  const fallback = (name: string, size: string, ascent: string, descent: string) => `@font-face {
  font-family: "${name}";
  src: local("Arial"), local("ArialMT"), local("Liberation Sans"), local("Helvetica");
  size-adjust: ${size};
  ascent-override: ${ascent};
  descent-override: ${descent};
  line-gap-override: 0%;
}`;
  return [
    ...faces,
    fallback("Inter Fallback", "107%", "90%", "22.4%"),
    fallback("Inter Tight Fallback", "96%", "90%", "22.4%"),
  ].join("\n");
}

/** <link rel="preload"> tags for the three faces every page shows first. */
export function fontPreloads(): string {
  return FONT_FILES.filter((f) => f.preload)
    .map(
      (f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/${f.file}">`,
    )
    .join("\n");
}
