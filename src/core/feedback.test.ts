import { describe, expect, it } from "vitest";
import { feedbackAddress, feedbackLink } from "./feedback";

describe("feedback (PRV-3)", () => {
  it("takes the address the build was given", () => {
    expect(feedbackAddress("someone@example.com")).toBe("someone@example.com");
    expect(feedbackAddress("  someone@example.com \n")).toBe("someone@example.com");
  });

  it("offers nothing when the build has no address", () => {
    expect(feedbackAddress(undefined)).toBeNull();
    expect(feedbackAddress("")).toBeNull();
    expect(feedbackAddress("   ")).toBeNull();
  });

  it("refuses anything that is not one plain address", () => {
    for (const value of [
      "not an address",
      "someone@",
      "@example.com",
      "someone@example",
      "a@example.com,b@example.com",
      "a@example.com;b@example.com",
      "a@example.com?cc=b@example.com",
      "a@example.com&bcc=b@example.com",
      "Some One <someone@example.com>",
    ]) {
      expect(feedbackAddress(value), value).toBeNull();
    }
  });

  it("opens the user's own email program with a subject that names the version", () => {
    const link = feedbackLink("someone@example.com", "1.2.3");
    expect(link).toBe(
      "mailto:someone@example.com?subject=Triya%20Board%20bug%20report%20(version%201.2.3)",
    );
    const url = new URL(link);
    expect(url.protocol).toBe("mailto:");
    expect(url.pathname).toBe("someone@example.com");
    expect(url.searchParams.get("subject")).toBe("Triya Board bug report (version 1.2.3)");
    expect([...url.searchParams.keys()]).toEqual(["subject"]);
  });
});
