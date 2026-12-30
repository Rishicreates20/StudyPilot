import { describe, expect, it, vi } from "vitest";
import type { Citation } from "@/lib/api/types";

vi.mock("@/lib/api/client", () => ({ api: {}, unwrap: vi.fn() }));

import { toBlocks, toInline } from "./blocks";
import { sseParser } from "./stream";
import { sources } from "./tutor";

describe("sseParser", () => {
  it("puts events back together however the network splits them", () => {
    const seen: [string, unknown][] = [];
    const feed = sseParser((n, d) => seen.push([n, d]));
    const raw = 'event: token\ndata: {"text":"a\\n\\nb"}\n\nevent: done\ndata: {"history_id":null}\n\n';
    for (const c of raw) feed(c);
    expect(seen).toEqual([["token", { text: "a\n\nb" }], ["done", { history_id: null }]]);
  });
});

describe("toBlocks", () => {
  it("reads paragraphs, bullets, steps and code", () => {
    expect(toBlocks("Two parts:\n- one\n- two\n\n1. first\n2. second\n\n```python\nx = 1\n\n- y\n```\nDone")).toEqual([
      { kind: "p", text: "Two parts:" },
      { kind: "ul", items: ["one", "two"], start: undefined },
      { kind: "ol", items: ["first", "second"], start: 1 },
      { kind: "code", text: "x = 1\n\n- y", language: "python" },
      { kind: "p", text: "Done" },
    ]);
  });
  it("shows code that is still being written", () => {
    expect(toBlocks("```js\nlet a")).toEqual([{ kind: "code", text: "let a", language: "js" }]);
  });
  it("leaves a minus sign or a decimal at the start of a line alone", () => {
    expect(toBlocks("-5 is less than\n3.14")).toEqual([{ kind: "p", text: "-5 is less than\n3.14" }]);
  });
});

describe("toInline", () => {
  it("finds bold and code but not powers", () => {
    expect(toInline("A **key term** in `a ** b`, 2 ** 3 ** 2")).toEqual([
      { kind: "text", value: "A " }, { kind: "bold", value: "key term" }, { kind: "text", value: " in " },
      { kind: "code", value: "a ** b" }, { kind: "text", value: ", 2 ** 3 ** 2" },
    ]);
  });
});

describe("sources", () => {
  const c = (document_title: string, page_number: number | null, page_unit: Citation["page_unit"]): Citation => ({
    document_id: "d", document_title, chunk_id: "c", page_number, page_unit, section: null, snippet: "", url: null,
  });
  it("names each source once with its pages and times", () => {
    expect(sources([c("Biology", 3, "page"), c("Lecture", 130, "seconds"), c("Biology", 5, "page"), c("Biology", 3, "page"), c("Typed", null, "none")]))
      .toBe("Biology, p. 3, p. 5; Lecture, 2:10; Typed");
  });
});
