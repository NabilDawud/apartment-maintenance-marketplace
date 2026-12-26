import { describe, expect, test } from "vitest";
import { assertUpcoming, dateInput, endOfDay, formatDate, formatDateTime, furthestDay } from "@/domain/dates";

describe("dates", () => {
  test("a date ends at midnight in Gaza, in winter and in summer time", () => {
    expect(endOfDay("2026-12-28")?.toISOString()).toBe("2026-12-28T21:59:59.999Z");
    expect(endOfDay("2026-07-10")?.toISOString()).toBe("2026-07-10T20:59:59.999Z");
  });

  test("every day of ten years ends at its last moment, also around both changes of the clock", () => {
    const clock = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Gaza", dateStyle: "short", timeStyle: "medium", hourCycle: "h23" });
    for (let day = Date.UTC(2025, 0, 1); day < Date.UTC(2035, 0, 1); day += 86_400_000) {
      const typed = new Date(day).toISOString().slice(0, 10);
      const end = endOfDay(typed)!;
      expect(clock.format(end)).toBe(`${typed}, 23:59:59`);
      // The next moment is another day.
      expect(dateInput(new Date(end.getTime() + 1)), typed).not.toBe(typed);
    }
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
    // A year later is the day before the clocks change.
    const last = new Date("2026-10-29T09:00:00Z");
    expect(dateInput(furthestDay(last))).toBe("2027-10-29");
    expect(() => assertUpcoming(endOfDay("2027-10-29"), "deadline", last)).not.toThrow();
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

  test("Arabic months are يناير, فبراير and so on", () => {
    const names = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
    names.forEach((name, month) => {
      const date = endOfDay(`2026-${String(month + 1).padStart(2, "0")}-05`)!;
      expect(formatDate(date, "ar")).toBe(`5 ${name} 2026`);
      expect(formatDateTime(date, "ar")).toContain(name);
    });
  });
});
