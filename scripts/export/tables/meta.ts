// What the project itself records about the data: the agency crosswalk that ties a place's
// checkbook, budget and payroll names together, the gaps (why a place lacks a dataset), the
// inventory of what each government publishes, and the transparency evidence. Each is a compiled
// file with a receipt of its own (kind compiled in the sources table).
import { validateAgencyCrosswalk } from "../../../schema/agencies.ts";
import { GAP_REASON_LABELS, INTERNAL_WORDS, validateGapsFile } from "../../../schema/gaps.ts";
import { inventoryFileSchema, inventoryPlaceId } from "../../../schema/inventory.ts";
import { criterion, validateEvidenceFile } from "../../../schema/transparency-evidence.ts";
import { checkJson } from "../../../shared/read-json.ts";
import { dateWords } from "../../../site/ui/format.ts";
import { text, type Cell } from "../columns.ts";
import { FileRows, type Extractor } from "../emit.ts";

const scopeOf = (id: string) => (id.length === 2 ? "state_government" : "city_government");

export const agencies: Extractor = {
  def: {
    name: "agencies",
    title: "Agency crosswalk",
    description:
      "For each place, the agencies that appear under matching names in at least two of its checkbook, budget and payroll (one row each, measure agency), with the ids and names each layer uses and how they were matched (normalized names or a reviewed alias), the audit findings that name the agency, and the names left unmatched in each layer (measure unmatched).",
    method: "docs/agencies-method.md",
    extra: [
      text("agency_slug", "The crosswalk's id for the agency."),
      text("agency_name", "The agency's name, as the site shows it."),
      text("checkbook_ids", "The agency's ids in the checkbook, separated by semicolons."),
      text("checkbook_names", "Its names in the checkbook, separated by ' | '."),
      text("budget_keys", "Its keys in the budget."),
      text("budget_names", "Its names in the budget, separated by ' | '."),
      text("payroll_ids", "Its ids in the payroll."),
      text("payroll_names", "Its names in the payroll, separated by ' | '."),
      text(
        "matched_by",
        "How each layer was matched: layer=normalized or layer=alias, separated by semicolons.",
      ),
      text(
        "findings",
        "Audit findings naming the agency: report id and finding number, separated by semicolons.",
      ),
      text("layer", "For an unmatched name: checkbook, budget or payroll."),
      text("unmatched_name", "A name in one layer that matched no other."),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/agencies", /^\d+\.json$/)) {
      const f = ctx.read(file, validateAgencyCrosswalk);
      const p = ctx.place(f.placeId);
      const out = new FileRows(ctx, "agencies", file, [
        ctx.compiled(file, `Agency crosswalk for ${f.name}`),
      ]);
      const base = {
        place: p,
        scope: scopeOf(f.placeId),
        unit: "text" as const,
        value: null,
        status: "final" as const,
      };
      // A row carries the licenses of the files it names agencies from (Oklahoma's budget books
      // are NoDerivatives, Mesa's checkbook NonCommercial): the layers it draws on.
      const layerFile = {
        checkbook: `data/checkbooks/${f.placeId}.json`,
        payroll: `data/payroll/${f.placeId}.json`,
        budget: `data/budgets/${f.placeId}/${f.layers.budget?.cycle ?? "none"}.json`,
      } as const;
      for (const a of f.agencies) {
        const how = (["checkbook", "budget", "payroll"] as const).flatMap((l) => {
          const ref = a[l];
          return ref === null ? [] : [`${l}=${ref.how}`];
        });
        yield out.row({
          ...base,
          measure: "agency",
          label: a.name,
          derivedFrom: (["checkbook", "budget", "payroll"] as const).flatMap((l) =>
            a[l] === null ? [] : [layerFile[l]],
          ),
          extra: {
            agency_slug: a.slug,
            agency_name: a.name,
            checkbook_ids: a.checkbook?.ids.join(";") ?? null,
            checkbook_names: a.checkbook?.names.join(" | ") ?? null,
            budget_keys: a.budget?.keys.join(";") ?? null,
            budget_names: a.budget?.names.join(" | ") ?? null,
            payroll_ids: a.payroll?.ids.join(";") ?? null,
            payroll_names: a.payroll?.names.join(" | ") ?? null,
            matched_by: how.join(";"),
            findings: a.findings.map((x) => `${x.reportId}:${x.referenceNumber}`).join(";") || null,
          },
        });
      }
      for (const layer of ["checkbook", "budget", "payroll"] as const)
        for (const name of f.unmatched[layer])
          yield out.row({
            ...base,
            measure: "unmatched",
            label: name,
            derivedFrom: [layerFile[layer]],
            extra: { layer, unmatched_name: name },
          });
    }
  },
};

export const gaps: Extractor = {
  def: {
    name: "gaps",
    title: "Gaps: why a place lacks a dataset",
    description:
      "Every place and dataset the site doesn't have, and why, as the site says it (measure gap.<dataset>, no value, missing not_reported): the government doesn't publish it, publishes it only as a search, its site turns automated requests away, the data leaves out too much to add up, and so on; with links to where the government publishes what it does, and the day it was checked. Missing means not published or not usable, never zero.",
    method: "docs/ARCHITECTURE.md",
    extra: [
      text("gap_dataset", "The dataset the place lacks."),
      text("reason", "Why, as a key."),
      text("reason_label", "Why, in the site's words."),
      text("gap_text", "The site's explanation for this place."),
      text("links", "Links the site gives, as label <url>, separated by ' | '."),
      { name: "checked", type: "DATE", description: "The day a person last checked the source." },
    ],
  },
  fact(r) {
    return `${String(r.place_name)} has no ${String(r.gap_dataset).replace(/_/g, " ")} data on the site: ${String(r.reason_label).toLowerCase()} (checked ${dateWords(String(r.checked))}).`;
  },
  *rows(ctx) {
    const file = "data/gaps.json";
    if (!ctx.exists(file)) return;
    const g = ctx.read(file, validateGapsFile);
    const out = new FileRows(ctx, "gaps", file, [
      ctx.compiled(file, "Why places lack datasets (gap notes)"),
    ]);
    for (const x of g.gaps) {
      if (!ctx.wanted(x.placeId)) continue;
      yield out.row({
        place: ctx.place(x.placeId),
        scope: scopeOf(x.placeId),
        measure: `gap.${x.dataset}`,
        label: GAP_REASON_LABELS[x.reason],
        value: null,
        missing: "not_reported",
        unit: "text",
        status: "final",
        asOf: x.checked,
        extra: {
          gap_dataset: x.dataset,
          reason: x.reason,
          reason_label: GAP_REASON_LABELS[x.reason],
          gap_text: x.text,
          links: x.links.map((l) => `${l.label} <${l.url}>`).join(" | ") || null,
          checked: x.checked,
        },
      });
    }
  },
};

/** A free-text field, unless it holds the working notes' words (the site never shows those). */
const clean = (s: string | null | undefined): Cell =>
  s === null || s === undefined || INTERNAL_WORDS.test(s) ? null : s;

export const inventory: Extractor = {
  def: {
    name: "inventory",
    title: "Inventory: what each government publishes",
    description:
      "For each state and city, what it publishes about its money, one row per kind (checkbook, enacted and proposed budget, payroll, grants, contracts, property tax, capital and debt, revenue detail, annual financial report, open data portal, and others): whether it exists, where, in what format, whether it is machine-readable, the years and how often it is updated, as a person found it on the day checked. The inventory's working notes are left out.",
    method: "docs/agents/queue.md",
    extra: [
      text("item", "What kind of publication."),
      text("exists", "yes, no, partial or unknown."),
      text("url", "Where the government publishes it."),
      text("format", "Its format."),
      text("machine_readable", "true, false, partial or unknown."),
      text("years", "The years it covers."),
      text("update_frequency", "How often it is updated."),
      text("payroll_license", "For payroll: the license the data carries, as found."),
      { name: "checked", type: "DATE", description: "The day the inventory was checked." },
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/inventory", /\.json$/)) {
      const f = ctx.read(file, (json, label) => checkJson(json, inventoryFileSchema, label));
      const id = inventoryPlaceId(f);
      if (!ctx.places.has(id) || !ctx.wanted(id)) continue;
      const out = new FileRows(ctx, "inventory", file, [
        ctx.compiled(file, `Inventory of what ${f.name} publishes`),
      ]);
      for (const [item, i] of Object.entries(f.items)) {
        if (i === undefined) continue;
        const mr = i.machine_readable;
        yield out.row({
          place: ctx.place(id),
          scope: scopeOf(id),
          measure: `inventory.${item}`,
          label: item.replace(/_/g, " "),
          value: null,
          unit: "text",
          status: "final",
          asOf: "checked" in i ? i.checked : f.checked,
          extra: {
            item,
            exists: i.exists,
            url: clean(i.url),
            format: clean(i.format),
            machine_readable: mr === null ? null : typeof mr === "boolean" ? String(mr) : clean(mr),
            years: clean(i.years),
            update_frequency: clean(i.update_frequency),
            payroll_license: "license" in i ? clean(i.license) : null,
            checked: "checked" in i ? i.checked : f.checked,
          },
        });
      }
    }
  },
};

export const transparencyEvidence: Extractor = {
  def: {
    name: "transparency_evidence",
    title: "Transparency evidence",
    description:
      "For each state, what a person found on 16 criteria of what it publishes about its money (payments searchable and downloadable, how current, years online, contracts, budgets, audit timing and opinion, pay by job title, single audit on time, open data, one budget website, debt tables, deferred maintenance, tax expenditure report): the answer, the evidence's address, the day checked and the note. No scores: the site doesn't publish scores until the criteria are approved.",
    method: "docs/transparency-criteria.md",
    extra: [
      text("criterion", "The criterion's number (1 to 16)."),
      text("criterion_name", "The criterion."),
      text("category", "Its category."),
      text(
        "answer",
        "yes, partial, no or unknown; for a number criterion, the number's row has the value.",
      ),
      text("evidence_url", "Where the evidence is."),
      { name: "checked", type: "DATE", description: "The day a person checked it." },
      text("note", "What the person found."),
    ],
  },
  *rows(ctx) {
    for (const file of ctx.files("data/transparency", /^\d{2}\.json$/)) {
      const id = /(\d{2})\.json$/.exec(file)?.[1] ?? "";
      const entries = ctx.read(file, validateEvidenceFile);
      const out = new FileRows(ctx, "transparency_evidence", file, [
        ctx.compiled(file, `Transparency evidence for ${ctx.place(id).name}`),
      ]);
      for (const e of entries) {
        const c = criterion(e.criterion);
        const numeric = typeof e.value === "number" ? e.value : null;
        yield out.row({
          place: ctx.place(id),
          scope: "state_government",
          measure: `criterion.${e.criterion}`,
          label: c.name,
          value: numeric,
          unit: numeric === null ? "text" : c.kind === "years" ? "years" : "days",
          status: "final",
          asOf: e.checked,
          extra: {
            criterion: String(e.criterion),
            criterion_name: c.name,
            category: c.category,
            answer: numeric === null ? String(e.value) : null,
            evidence_url: e.url === "" ? null : e.url,
            checked: e.checked,
            note: e.note,
          },
        });
      }
    }
  },
};
