import { describe, expect, test } from "vitest";
import { agorotToInput, formatMoney, parseShekels } from "@/domain/money";

describe("prices", () => {
  test.each([
    ["150", 15000],
    ["150.5", 15050],
    ["150.50", 15050],
    ["0.10", 10],
    ["١٥٠٫٥٠", 15050],
    ["1,250.75", 125075],
    [" 80 ", 8000],
    ["10000001", 1_000_000_100],
  ])("%j is %i agorot", (typed, agorot) => expect(parseShekels(typed)).toBe(agorot));

  test.each(["", "0", "-5", "abc", "1.234", "1e5", "NaN", "1,2,3"])("%j is refused", (typed) =>
    expect(parseShekels(typed)).toBeNull());

  test("prices show two decimals, the shekel sign and Latin digits in both languages", () => {
    expect(formatMoney(15050, "en")).toBe("₪150.50");
    expect(formatMoney(15050, "ar")).toMatch(/150\.50/);
    expect(formatMoney(15050, "ar")).toMatch(/₪/);
  });

  test("a saved price can be edited without changing it", () => {
    for (const agorot of [10, 15050, 15000, 125075]) expect(parseShekels(agorotToInput(agorot))).toBe(agorot);
  });
});
