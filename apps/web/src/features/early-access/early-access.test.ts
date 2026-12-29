import { describe, expect, it } from "vitest";
import { mergeAttribution, parseAttribution } from "./attribution";
import { CONSENT_TEXT, EMPTY, toRequest, validateEarlyAccess, type EarlyAccessValues } from "./form";

describe("parseAttribution", () => {
  it("reads UTM tags and a referral code", () => {
    expect(parseAttribution("?utm_source=linkedin&utm_campaign=w1&utm_content=p1&ref=ab3def9k&x=1")).toEqual({
      utm_source: "linkedin", utm_campaign: "w1", utm_content: "p1", referred_by_code: "AB3DEF9K",
    });
  });

  it("trims, caps length and ignores a malformed ref", () => {
    const a = parseAttribution(`?utm_source=%20${"x".repeat(150)}&utm_medium=&ref=no!`);
    expect(a.utm_source).toBe("x".repeat(100));
    expect(a).not.toHaveProperty("utm_medium");
    expect(a).not.toHaveProperty("referred_by_code");
  });
});

describe("mergeAttribution", () => {
  it("keeps the first touch and fills a missing referral code", () => {
    const first = { utm_source: "linkedin", utm_content: "p1" };
    expect(mergeAttribution(first, { utm_source: "instagram", referred_by_code: "ABCDEFGH" })).toEqual({
      utm_source: "linkedin", utm_content: "p1", referred_by_code: "ABCDEFGH",
    });
    expect(mergeAttribution({}, { utm_source: "whatsapp" })).toEqual({ utm_source: "whatsapp" });
  });
});

const filled: EarlyAccessValues = {
  ...EMPTY, name: " Priya ", email: " priya@kiit.ac.in ", college: "KIIT", gradYear: "2027", goal: "placements",
  targetMonth: "2027-03", isAdult: true, consent: true,
};

describe("validateEarlyAccess", () => {
  const now = new Date("2026-12-06T00:00:00Z");

  it("accepts a complete form", () => {
    expect(validateEarlyAccess(filled, now)).toEqual({});
  });

  it("flags every missing or invalid field", () => {
    const e = validateEarlyAccess({ ...EMPTY, email: "nope", gradYear: "1990" }, now);
    expect(Object.keys(e).sort()).toEqual(["consent", "email", "goal", "gradYear", "isAdult", "name"]);
  });
});

describe("someone who isn't at college", () => {
  const v = { ...filled, college: " ", gradYear: "" };
  it("can join with both fields empty", () => {
    expect(validateEarlyAccess(v, new Date("2026-12-06T00:00:00Z"))).toEqual({});
    expect(toRequest(v, {})).toMatchObject({ college: null, grad_year: null });
  });
});

describe("toRequest", () => {
  it("builds the API body with consent wording and attribution", () => {
    const body = toRequest(filled, { utm_source: "linkedin", referred_by_code: "ABCDEFGH" });
    expect(body).toMatchObject({
      email: "priya@kiit.ac.in", name: "Priya", grad_year: 2027, main_goal: "placements", target_month: "2027-03-01",
      is_adult: true, consent_contact: true, consent_text: CONSENT_TEXT, website: null, utm_source: "linkedin",
      referred_by_code: "ABCDEFGH",
    });
    expect(toRequest({ ...filled, targetMonth: "" }, {}).target_month).toBeNull();
  });
});
