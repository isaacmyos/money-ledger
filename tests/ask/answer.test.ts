// The answer loop with a mocked model: tools run in code, the answer is checked against their
// results, a failed answer is rewritten once, and a second failure falls back to the tools' own
// sentences. No API key and no network.
import { describe, expect, it } from "vitest";
import {
  answer,
  fallbackText,
  SYSTEM_PROMPT,
  type ModelRequest,
  type ModelResponse,
} from "../../site/ask/answer.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { facts } from "./fixture.ts";

const toolUse = (name: string, input: unknown, id = "t1"): ModelResponse => ({
  content: [{ type: "tool_use", id, name, input }],
  stop_reason: "tool_use",
  usage: { input_tokens: 100, output_tokens: 20 },
});
const say = (text: string): ModelResponse => ({
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  usage: { input_tokens: 200, output_tokens: 50 },
});

/** A model that replies from a script, and records what it was sent. */
function scripted(...replies: ModelResponse[]) {
  const calls: ModelRequest[] = [];
  return {
    calls,
    callModel: async (body: ModelRequest) => {
      calls.push(structuredClone(body));
      const next = replies.shift();
      if (next === undefined) throw new Error("the model was called more times than scripted");
      return next;
    },
  };
}

const input = {
  question: "How much did Testland spend in 2023?",
  history: [],
  pageContext: "The reader is on the site's home page.",
  today: "December 14, 2026",
};

describe("answer", () => {
  it("runs the tools the model asks for and shows a verified answer with its sources", async () => {
    const m = scripted(
      toolUse("get_finances", { place: "Testland" }),
      say(
        "Testland's state government spent **$12.3 billion** in fiscal 2023 ([spending](/tl/spending/)), $6,142 per resident.",
      ),
    );
    const steps: string[] = [];
    const out = await answer(input, {
      facts,
      callModel: m.callModel,
      model: "test-model",
      onStep: (s) => steps.push(s),
    });
    expect(out.check).toBe("verified");
    expect(out.text).toContain("$12.3 billion");
    expect(out.sources.map((s) => s.href)).toEqual([
      "/tl/",
      "/tl/spending/",
      "/tl/revenue/",
      "/tl/debt/",
    ]);
    expect(steps).toEqual(["Looked up Testland's revenue, spending and debt"]);
    // The model got the tool's result and the rules.
    expect(m.calls).toHaveLength(2);
    expect(m.calls[0]?.model).toBe("test-model");
    expect(m.calls[0]?.system[0]?.text).toBe(SYSTEM_PROMPT);
    const second = m.calls[1]?.messages.at(-1);
    expect(JSON.stringify(second)).toContain("12345678901");
  });

  it("asks once for a rewrite when a number isn't in the tool results", async () => {
    const m = scripted(
      toolUse("get_finances", { place: "Testland" }),
      say("Testland spent $13.1 billion in fiscal 2023."),
      say("Testland spent $12.3 billion in fiscal 2023."),
    );
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("rewritten");
    expect(out.text).toBe("Testland spent $12.3 billion in fiscal 2023.");
    const retry = m.calls[2];
    expect(retry?.tool_choice).toEqual({ type: "none" });
    expect(JSON.stringify(retry?.messages.at(-1))).toContain("$13.1 billion");
  });

  it("falls back to the tools' own sentences when the rewrite fails too", async () => {
    const m = scripted(
      toolUse("get_finances", { place: "Testland" }),
      say("Testland spent $13.1 billion."),
      say("Testland spent about $14 billion, 27% more."),
    );
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("fallback");
    expect(out.unsupported).toEqual(["$14 billion", "27%"]);
    const summary = runTool(facts, "get_finances", { place: "Testland" });
    expect("summary" in summary).toBe(true);
    expect(out.text).toBe(fallbackText([summary]));
    expect(out.text).toContain("Testland's state government, fiscal 2023: spending $12.3 billion");
    // Sources stay: the fallback still links the pages its figures are on.
    expect(out.sources.length).toBeGreaterThan(0);
  });

  it("checks an answer given without any lookup: no numbers may appear", async () => {
    const m = scripted(say("Testland spent $50 billion."), say("I don't know that figure."));
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("rewritten");
    expect(out.text).toBe("I don't know that figure.");

    const off = scripted(say("I can only help with questions about this site's figures."));
    const polite = await answer(
      { ...input, question: "Write me a poem" },
      { facts, callModel: off.callModel, model: "m" },
    );
    expect(polite.check).toBe("verified");
    expect(off.calls).toHaveLength(1);
  });

  it("says plainly when there is nothing to quote", async () => {
    const m = scripted(say("It was $3 billion."), say("It was $3 billion."));
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("fallback");
    expect(out.text).toMatch(/^I couldn't find figures for that in this site's data/);
    expect(out.sources).toEqual([]);
  });

  it("unlinks addresses the tools didn't return", async () => {
    const m = scripted(
      toolUse("why_missing", { place: "Testland" }),
      say(
        "Testland publishes payments only as a search ([its search](https://example.gov/checkbook), [our page](/tl/agencies/), [a guess](/tl/payees/)).",
      ),
    );
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("verified");
    expect(out.text).toBe(
      "Testland publishes payments only as a search ([its search](https://example.gov/checkbook), [our page](/tl/agencies/), a guess).",
    );
  });

  it("stops looking things up after the last turn and makes the model answer", async () => {
    const m = scripted(
      toolUse("get_finances", { place: "Testland" }, "a"),
      toolUse("get_finances", { place: "Testland" }, "b"),
      say("Testland spent $12.3 billion in fiscal 2023."),
    );
    const out = await answer(input, { facts, callModel: m.callModel, model: "m", maxTurns: 3 });
    expect(out.check).toBe("verified");
    expect(m.calls[2]?.tool_choice).toEqual({ type: "none" });
  });

  it("passes earlier turns and the reader's page to the model", async () => {
    const m = scripted(say("Yes."));
    await answer(
      {
        ...input,
        question: "And in 2022?",
        history: [{ q: "Spending in 2023?", a: "It was $12.3 billion." }],
      },
      { facts, callModel: m.callModel, model: "m" },
    );
    const msgs = m.calls[0]?.messages ?? [];
    expect(msgs.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    const first = msgs[0]?.content;
    expect(typeof first === "string" ? first : "").toContain(
      "The reader is on the site's home page. Today is December 14, 2026.",
    );
    expect(msgs[2]?.content).toBe("And in 2022?");
  });

  it("reports a failing tool to the model as an error, and answers from what worked", async () => {
    const m = scripted(
      {
        content: [
          { type: "tool_use", id: "x", name: "get_finances", input: { place: "Atlantis" } },
          { type: "tool_use", id: "y", name: "get_finances", input: { place: "Testland" } },
        ],
        stop_reason: "tool_use",
      },
      say("The site has no Atlantis. Testland spent $12.3 billion in fiscal 2023."),
    );
    const out = await answer(input, { facts, callModel: m.callModel, model: "m" });
    expect(out.check).toBe("verified");
    const results = m.calls[1]?.messages.at(-1)?.content as { is_error?: boolean }[];
    expect(results.map((r) => r.is_error === true)).toEqual([true, false]);
  });
});
