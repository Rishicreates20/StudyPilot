// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  MEMORY_STORAGE_KEY, forgetLearningMemory, getCachedFromMemory, loadLearningMemory, putCachedInMemory, setMemoryOwner,
  trackTopicSelection, updateLearnerProfileMemory,
} from "./memory";

const exam = () => loadLearningMemory().profile.exam_or_certification;

describe("learning memory on a shared device", () => {
  beforeEach(() => {
    setMemoryOwner(null);
    localStorage.clear();
  });

  it("gives the next learner a clean start, and the first one theirs back", () => {
    setMemoryOwner("asha");
    updateLearnerProfileMemory({ exam_or_certification: "GATE" });
    trackTopicSelection("Thermodynamics");
    putCachedInMemory("lesson", "sig", { id: "asha-lesson" });

    setMemoryOwner(null);
    expect(exam()).toBe("");

    setMemoryOwner("ben");
    expect(exam()).toBe("");
    expect(loadLearningMemory().frequentTopics).toEqual([]);
    expect(getCachedFromMemory("sig")).toBeNull();
    updateLearnerProfileMemory({ exam_or_certification: "IELTS" });

    setMemoryOwner("asha");
    expect(exam()).toBe("GATE");
  });

  it("stores nothing while nobody is signed in", () => {
    updateLearnerProfileMemory({ exam_or_certification: "GATE" });
    expect(localStorage.length).toBe(0);
  });

  it("tells open screens to re-read when the account changes", () => {
    let told = 0;
    const count = () => told++;
    window.addEventListener("studypilot:memory-updated", count);
    setMemoryOwner("asha");
    setMemoryOwner("asha"); // a refreshed token isn't a new account
    window.removeEventListener("studypilot:memory-updated", count);
    expect(told).toBe(1);
  });

  it("removes a deleted account's memory", () => {
    setMemoryOwner("asha");
    updateLearnerProfileMemory({ exam_or_certification: "GATE" });
    forgetLearningMemory();
    expect(exam()).toBe("");
    expect(localStorage.length).toBe(0);
  });

  describe("memory saved before accounts were kept apart", () => {
    const old = JSON.stringify({ profile: { exam_or_certification: "GATE" } });

    it("goes to the learner who is still signed in", () => {
      localStorage.setItem(MEMORY_STORAGE_KEY, old);
      setMemoryOwner("asha");
      expect(exam()).toBe("GATE");
      setMemoryOwner("ben");
      expect(exam()).toBe("");
    });

    it("is dropped when nobody is signed in", () => {
      localStorage.setItem(MEMORY_STORAGE_KEY, old);
      setMemoryOwner(null);
      setMemoryOwner("ben");
      expect(exam()).toBe("");
    });
  });
});
