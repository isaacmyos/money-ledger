import { describe, expect, it } from "vitest";
import { cssPart, uiCss } from "../../site/ui/assets.ts";
import { US_MAP_PLACES, usMap, type MapValue } from "../../site/ui/components/map.ts";

const LEGEND = {
  title: "Sample groups",
  buckets: ["Low", "Lower middle", "Middle", "Upper middle", "High"],
  noData: "No data",
};

function values(nullFips: readonly string[] = []): Record<string, MapValue> {
  const out: Record<string, MapValue> = {};
  US_MAP_PLACES.forEach((p, i) => {
    out[p.fips] = nullFips.includes(p.fips)
      ? { bucket: null, label: "no data", href: `/s/${p.abbr}/` }
      : { bucket: i % 5, label: `$${i} per resident`, href: `/s/${p.abbr}/` };
  });
  return out;
}

const render = (v = values()) =>
  usMap({ id: "t", title: "Test map", values: v, legend: LEGEND, valueLabel: "Per resident" });

const svgOf = (html: string): string => /<svg class="map-svg"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";

describe("usMap", () => {
  it("draws all 50 states and DC", () => {
    const svg = svgOf(render());
    expect(US_MAP_PLACES).toHaveLength(51);
    expect(svg.match(/<path class="map-shape/g)).toHaveLength(51);
    for (const p of US_MAP_PLACES) expect(svg).toContain(`data-fips="${p.fips}"`);
    expect(svg).toContain('aria-label="DC, District of Columbia:');
  });

  it("wraps every path in a link with an accessible name", () => {
    const svg = svgOf(render());
    const links = svg.match(/<a [^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(links).toHaveLength(51);
    for (const link of links) {
      expect(link).toMatch(/href="\/s\/[A-Z]{2}\/"/);
      // Label in name: the accessible name starts with the visible abbreviation.
      const abbr = /aria-hidden="true">([A-Z]{2})<\/text>/.exec(link)?.[1] ?? "";
      expect(link).toMatch(new RegExp(`aria-label="${abbr}, [A-Za-z ]+: [^"]+"`));
      // No <title>: its native tooltip is replaced by the site's own.
      expect(link).not.toContain("<title>");
      expect(link).toContain("<path ");
    }
    expect(svg).toContain('aria-label="AL, Alabama: $');
  });

  it("keeps keyboard order alphabetical by state name", () => {
    const names = [...svgOf(render()).matchAll(/aria-label="[A-Z]{2}, ([^:"]+):/g)].map(
      (m) => m[1] ?? "",
    );
    expect(names).toHaveLength(51);
    expect(names).toEqual([...names].sort());
    expect(names[0]).toBe("Alabama");
    expect(names.at(-1)).toBe("Wyoming");
  });

  it("uses no inline style attributes or scripts", () => {
    const html = render(values(["27"]));
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toMatch(/<script|<style|\son[a-z]+=/);
  });

  it("has a legend in words, with every group", () => {
    const html = render(values(["27"]));
    expect(html).toContain('class="map-legend"');
    for (const words of [...LEGEND.buckets, "No data", "Sample groups"])
      expect(html).toContain(words);
  });

  it("draws null as the hatch, never the lowest color", () => {
    const html = render(values(["27", "56"]));
    const minnesota = /<a [^>]*data-fips="27"[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";
    expect(minnesota).toContain('fill="url(#t-nodata)"');
    expect(minnesota).toContain("map-none");
    expect(minnesota).not.toMatch(/map-b[1-5]/);
    expect(html).toContain('<pattern id="t-nodata"');
    expect(html).toContain("map-swatch--none");
    const colored = /<a [^>]*data-fips="01"[\s\S]*?<\/a>/.exec(html)?.[0] ?? "";
    expect(colored).not.toContain("url(#");
  });

  it("omits the no-data legend entry when nothing is missing", () => {
    expect(render()).not.toContain("map-swatch--none");
  });

  it("includes a list of the same values in a details element", () => {
    const html = render(values(["27"]));
    const list = /<details class="map-list">[\s\S]*<\/details>/.exec(html)?.[0] ?? "";
    expect(list).toContain("<table");
    expect(list.match(/<th scope="row">/g)).toHaveLength(102); // 51, in two sort orders
    expect(list).toContain("Highest first");
    expect(list).toContain('<a href="/s/MN/">Minnesota</a>');
  });

  it("is deterministic", () => {
    expect(render(values(["27"]))).toBe(render(values(["27"])));
  });

  it("refuses a map that is missing a state or has a bad bucket", () => {
    const v = values();
    delete v["27"];
    expect(() => render(v)).toThrow(/Minnesota/);
    expect(() => render({ ...values(), "27": { bucket: 5, label: "x", href: "/" } })).toThrow(
      /bucket/,
    );
    expect(() => render({ ...values(), "72": { bucket: 0, label: "x", href: "/" } })).toThrow(/72/);
  });

  it("escapes labels and links", () => {
    const v = { ...values(), "27": { bucket: 0, label: '<b>"x"</b>', href: '/a"b' } };
    const html = render(v);
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;b&gt;");
  });

  it("ships a CSS class for every ramp step", () => {
    const css = `${uiCss()}${cssPart("extra")}`;
    for (let i = 1; i <= 5; i++) {
      expect(css).toContain(`.map-b${i} {`);
      expect(css).toContain(`--map-${i}:`);
    }
  });
});

/** Every point of a path as written by pipeline/geo: "M" then relative "l" runs, closed by "z". */
function pathBounds(d: string): { x0: number; y0: number; x1: number; y1: number } {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const ring of d.split("M").slice(1)) {
    const [start = "", rest = ""] = ring.replace("z", "").split("l");
    const [sx = 0, sy = 0] = (start.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const deltas = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    let x = sx;
    let y = sy;
    const visit = (): void => {
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.y0 = Math.min(box.y0, y);
      box.y1 = Math.max(box.y1, y);
    };
    visit();
    for (let i = 0; i + 1 < deltas.length; i += 2) {
      x += deltas[i] ?? 0;
      y += deltas[i + 1] ?? 0;
      visit();
    }
  }
  return box;
}

describe("usMap geometry", () => {
  it("keeps every path inside the viewBox", () => {
    const html = render();
    const [vx, vy, vw, vh] = (/viewBox="([^"]+)"/.exec(html)?.[1] ?? "").split(" ").map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const paths = [...html.matchAll(/<path class="map-shape[^"]*" d="([^"]+)"/g)];
    expect(paths).toHaveLength(51);
    for (const [, d = ""] of paths) {
      const b = pathBounds(d);
      expect(b.x0).toBeGreaterThanOrEqual(vx);
      expect(b.y0).toBeGreaterThanOrEqual(vy);
      expect(b.x1).toBeLessThanOrEqual(vx + vw);
      expect(b.y1).toBeLessThanOrEqual(vy + vh);
    }
  });
});
