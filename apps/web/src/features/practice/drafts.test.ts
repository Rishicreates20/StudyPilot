// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearDraft, dismissSuggestion, initialSource, loadDraft, preferredLanguage, saveDraft, setPreferredLanguage, suggestionDismissed } from "./drafts";
import { verdictInfo } from "./verdict";

const starter = { py: "# py", cpp: "// cpp", c: "/* c */" };

describe("practice drafts", () => {
  beforeEach(() => localStorage.clear());

  it("opens with the draft, then the last submission in that language, then the starter", () => {
    expect(initialSource("a", "py", starter, null)).toBe("# py");
    expect(initialSource("a", "py", starter, { language: "cpp", source: "int main(){}" })).toBe("# py");
    expect(initialSource("a", "cpp", starter, { language: "cpp", source: "int main(){}" })).toBe("int main(){}");
    saveDraft("a", "cpp", "draft");
    expect(initialSource("a", "cpp", starter, { language: "cpp", source: "int main(){}" })).toBe("draft");
    clearDraft("a", "cpp");
    expect(loadDraft("a", "cpp")).toBeNull();
  });

  it("keeps only the newest drafts", () => {
    for (let i = 0; i < 50; i++) saveDraft(`p${i}`, "py", String(i));
    expect(loadDraft("p49", "py")).toBe("49");
    expect(loadDraft("p0", "py")).toBeNull();
  });

  it("survives broken storage", () => {
    localStorage.setItem("studypilot-practice-drafts-v1", "{not json");
    expect(loadDraft("a", "py")).toBeNull();
    saveDraft("a", "py", "ok");
    expect(loadDraft("a", "py")).toBe("ok");
  });

  it("remembers the language and hides the suggestion for two weeks", () => {
    expect(preferredLanguage()).toBe("py");
    setPreferredLanguage("c");
    expect(preferredLanguage()).toBe("c");
    const t = 1_000_000_000_000;
    expect(suggestionDismissed(t)).toBe(false);
    dismissSuggestion(t);
    expect(suggestionDismissed(t + 13 * 86_400_000)).toBe(true);
    expect(suggestionDismissed(t + 15 * 86_400_000)).toBe(false);
  });

  it("names unknown verdicts safely", () => {
    expect(verdictInfo("AC").label).toBe("Accepted");
    expect(verdictInfo("???").label).toBe("Runner error");
  });
});
