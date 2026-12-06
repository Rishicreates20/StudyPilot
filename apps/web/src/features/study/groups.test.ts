import { describe, expect, it } from "vitest";
import { formatCode, inviteLink } from "./groups";

describe("group invites", () => {
  it("formats codes and links", () => {
    expect(formatCode("ABCD2345")).toBe("ABCD-2345");
    expect(inviteLink("ABCD2345", "https://app.example")).toBe("https://app.example/groups?join=ABCD2345");
  });
});
