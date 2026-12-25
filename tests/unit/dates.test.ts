import { describe, expect, test } from "vitest";
import { assertUpcoming, dateInput, endOfDay, formatDate, formatDateTime, furthestDay } from "@/domain/dates";

describe("dates", () => {
  test("a date ends at midnight in Gaza, in winter and in summer time", () => {
    expect(endOfDay("2026-12-28")?.toISOString()).toBe("2026-12-28T21:59:59.999Z");
    expect(endOfDay("2026-07-10")?.toISOString()).toBe("2026-07-10T20:59:59.999Z");
  });

  test.each(["", "2026-02-30", "2026-13-01", "28/12/2026", "tomorrow", "2026-12-28T10:00"])("%j is not a date", (typed) =>
    expect(endOfDay(typed)).toBeNull());

  test("a day for offers and visits lies between today and a year from now", () => {
    const now = new Date("2026-12-25T09:00:00Z");
    const check = (day: string) => assertUpcoming(endOfDay(day), "deadline", now);
    expect(dateInput(furthestDay(now))).toBe("2027-12-25");
    for (const day of ["2026-12-25", "2027-06-30", "2027-12-25"]) expect(() => check(day)).not.toThrow();
    expect(() => check("2026-12-24")).toThrow(expect.objectContaining({ code: "DATE_IN_PAST", field: "deadline" }));
    for (const day of ["2027-12-26", "2062-01-01", "9999-12-31"]) expect(() => check(day)).toThrow(expect.objectContaining({ code: "DATE_TOO_FAR", field: "deadline" }));
    expect(() => assertUpcoming(null, "deadline", now)).not.toThrow();
  });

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
