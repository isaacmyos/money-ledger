// The header search's matching and ranking (site/ui/search-rank.ts), which interactions.ts runs in
// the browser over /data/search.json and, on a place's pages, the place's own index.
import { describe, expect, it } from "vitest";
import {
  countWords,
  fold,
  fromPlace,
  fromSite,
  rank,
  score,
  type PlaceIndex,
  type Row,
} from "../../site/ui/search-rank.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

const row = (kind: Row["kind"], name: string, sub = ""): Row => ({
  kind,
  name,
  sub,
  value: "",
  href: `/${name}/`,
});

describe("score", () => {
  it("ranks exact, then leading, then word-leading, then anywhere", () => {
    expect(score("Hennepin County", "County", "hennepin county")).toBe(0);
    expect(score("Hennepin County", "County", "henn")).toBe(1);
    expect(score("Department of Human Services", "", "human serv")).toBe(2);
    expect(score("Snow And Ice Removal", "Cost center", "cost center snow")).toBe(3);
    expect(score("Department of Human Services", "", "umanserv")).toBeNull();
  });

  it("needs every word typed", () => {
    expect(score("Saint Paul", "City", "saint xyz")).toBeNull();
    expect(score("Saint Paul", "City", "")).toBeNull();
  });

  it("sets case, accents, apostrophes and ampersands aside", () => {
    expect(fold("Doña Ana County")).toBe("dona ana county");
    expect(fold("MN St Colleges & Universities")).toBe("mn st colleges and universities");
    expect(score("St. Paul's School", "", "st pauls")).toBe(1);
    expect(score("BLUE CROSS/BLUE SHIELD OF KC", "", "blue shield")).toBe(2);
  });
});

describe("rank", () => {
  const rows = [
    row("place", "Minneapolis"),
    row("agency", "Minnesota Zoo"),
    row("payee", "Big Minnesota Co"),
    row("payee", "Minnesota Power"),
    row("local", "Minnesota City"),
    row("local", "Minnesota Lake"),
    row("local", "Minnesota Falls Township"),
    row("page", "Every payee", "Payees tab"),
  ];

  it("groups by kind, best match first within a group, then the index's order", () => {
    const groups = rank(rows, "minnesota", 5);
    expect(groups.map((g) => g.kind)).toEqual(["agency", "payee", "local"]);
    expect(itemAt(groups, 1).rows.map((r) => r.name)).toEqual([
      "Minnesota Power",
      "Big Minnesota Co",
    ]);
    expect(groups.map((g) => g.label)).toEqual(["Agencies", "Payees", "Local governments"]);
  });

  it("puts a group with an exact match ahead of groups with only weaker ones", () => {
    const groups = rank([...rows, row("local", "Minnesota")], "minnesota", 5);
    expect(firstOf(groups).kind).toBe("local");
    expect(firstOf(firstOf(groups).rows).name).toBe("Minnesota");
  });

  it("keeps KINDS order among groups that match equally well", () => {
    const groups = rank([row("page", "Budget plan"), row("job", "Budget analyst")], "budget", 5);
    expect(groups.map((g) => g.kind)).toEqual(["job", "page"]);
  });

  it("caps each group and says how many matched", () => {
    const [local] = rank(rows, "minnesota", 2).filter((g) => g.kind === "local");
    expect(local!.rows).toHaveLength(2);
    expect(local!.total).toBe(3);
  });

  it("uses the place's own labels", () => {
    const [g] = rank([row("agency", "Snow And Ice Removal")], "snow", 5, {
      agency: "Cost centers and departments",
    });
    expect(g!.label).toBe("Cost centers and departments");
  });

  it("says how many results each group shows, for screen readers", () => {
    expect(countWords(rank(rows, "minnesota", 2))).toBe(
      "5 results: 1 in Agencies, 2 in Payees, 2 in Local governments",
    );
    expect(countWords([])).toBe("No results");
  });
});

describe("indexes", () => {
  it("reads the site's rows as places, and its national pages as pages", () => {
    expect(fromSite(["Minnesota", "State", "$9,000", "/mn/"]).kind).toBe("place");
    expect(fromSite(["Glossary", "Words", "", "/glossary/", "s"]).kind).toBe("page");
  });

  it("puts a place's rows under its address, or on its kind's table searched by name", () => {
    const index: PlaceIndex = {
      name: "Minnesota",
      base: "/mn/",
      labels: {},
      find: { p: "/mn/agencies/payees/" },
      rows: [
        ["p", "BLUE PLUS", "Organization", "agencies/payee/blue-plus/"],
        ["p", "Small Co & Sons", "Organization"],
        ["l", "Minneapolis City", "City or town", "/mn/minneapolis/"],
        ["j", "Clerk", "3 employees"],
      ],
    };
    expect(fromPlace(index).map((r) => [r.kind, r.href])).toEqual([
      ["payee", "/mn/agencies/payee/blue-plus/"],
      ["payee", "/mn/agencies/payees/?q=Small%20Co%20%26%20Sons"],
      ["local", "/mn/minneapolis/"],
    ]);
  });
});
