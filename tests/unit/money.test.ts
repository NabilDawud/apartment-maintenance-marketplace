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
    // With the currency, in front or behind.
    ["₪150", 15000],
    ["150 ₪", 15000],
    ["₪ 1,250.75", 125075],
    ["150 شيكل", 15000],
    ["١٥٠ شيقل", 15000],
    ["150 NIS", 15000],
    ["150.5ILS", 15050],
    ["150 shekels", 15000],
    // A comma for agorot.
    ["150,50", 15050],
    ["150,5", 15050],
    ["150،50", 15050],
    // Commas and spaces between thousands.
    ["1,500", 150000],
    ["1،500", 150000],
    ["١٬٥٠٠٫٥٠", 150050],
    ["1 500", 150000],
    ["1\u00a0500", 150000],
    ["1 500,50", 150050],
    ["1 000 000", 100_000_000],
    ["1,000,000.00", 100_000_000],
    // As the app writes it in Arabic, with a mark that nobody can see.
    ["\u200f1,500.50\u00a0₪", 150050],
  ])("%j is %i agorot", (typed, agorot) => expect(parseShekels(typed)).toBe(agorot));

  test.each(["", "0", "-5", "abc", "1.234", "1e5", "NaN", "1,2,3", "₪", "150 $", "100-150", "150 + 20", "1.500", "1,500,50", "1,50,000", "0,500", "1500,500", "1 500,000", "1,500 000", "150 50", "1.500,50", "150,", "₪1₪5"])("%j is refused", (typed) =>
    expect(parseShekels(typed)).toBeNull());

  test("prices show two decimals, the shekel sign and Latin digits in both languages", () => {
    expect(formatMoney(15050, "en")).toBe("₪150.50");
    expect(formatMoney(15050, "ar")).toMatch(/150\.50/);
    expect(formatMoney(15050, "ar")).toMatch(/₪/);
  });

  test("a saved price can be edited without changing it", () => {
    for (const agorot of [10, 15050, 15000, 125075]) {
      expect(parseShekels(agorotToInput(agorot))).toBe(agorot);
      for (const locale of ["ar", "en"]) expect(parseShekels(formatMoney(agorot, locale))).toBe(agorot);
    }
  });
});
