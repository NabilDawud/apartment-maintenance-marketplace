import { describe, expect, test } from "vitest";
import { dateInput, endOfDay, formatDate, formatDateTime } from "@/domain/dates";

describe("dates", () => {
  test("a date ends at midnight in Gaza, in winter and in summer time", () => {
    expect(endOfDay("2026-12-28")?.toISOString()).toBe("2026-12-28T21:59:59.999Z");
    expect(endOfDay("2026-07-10")?.toISOString()).toBe("2026-07-10T20:59:59.999Z");
  });

  test.each(["", "2026-02-30", "2026-13-01", "28/12/2026", "tomorrow", "2026-12-28T10:00"])("%j is not a date", (typed) =>
    expect(endOfDay(typed)).toBeNull());

  test("a saved date goes back into a date field unchanged", () => {
    expect(dateInput(endOfDay("2026-12-28")!)).toBe("2026-12-28");
    expect(dateInput(endOfDay("2026-07-10")!)).toBe("2026-07-10");
  });

  test("dates are written in the chosen language with Latin digits", () => {
    const date = endOfDay("2026-12-28")!;
    expect(formatDate(date, "en")).toBe("28 Dec 2026");
    expect(formatDate(date, "ar")).toMatch(/28.*2026/);
    expect(formatDate(date, "ar")).not.toMatch(/[A-Za-z٠-٩]/);
    expect(formatDateTime(date, "en")).toMatch(/28 Dec 2026.*23:59/);
  });
});
