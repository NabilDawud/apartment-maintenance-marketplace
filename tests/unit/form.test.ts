import { describe, expect, test } from "vitest";
import { DomainError } from "@/domain/errors";
import { Form } from "@/server/form";

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, values] of Object.entries(fields)) for (const value of [values].flat()) data.append(name, value);
  return new Form(data);
}

/** The code and the field a person sees when `read` fails. */
function problem(read: () => unknown) {
  try {
    read();
  } catch (error) {
    if (error instanceof DomainError) return [error.code, error.field, error.detail].filter(Boolean).join(" ");
    throw error;
  }
  return null;
}

describe("reading forms", () => {
  test("text is trimmed, and text of only spaces counts as empty", () => {
    expect(form({ title: "  Leak \r\n under the sink " }).text("title", 40)).toBe("Leak \n under the sink");
    expect(problem(() => form({ title: "   " }).text("title", 40))).toBe("REQUIRED title");
    expect(problem(() => form({ title: "12345" }).text("title", 4))).toBe("TOO_LONG title 4");
    expect(form({ note: " " }).optional("note", 40)).toBeNull();
  });

  test("line breaks count once, as they do in the browser's own limit", () => {
    expect(form({ note: "a\r\nb" }).text("note", 3)).toBe("a\nb");
  });

  test("numbers and prices are read in Arabic and Latin digits", () => {
    expect(form({ years: "٧" }).integer("years", 0, 60)).toBe(7);
    expect(form({ total: "١٥٠٫٥٠" }).price("total")).toBe(15050);
    for (const years of ["61", "-1", "2.5", "many"]) expect(problem(() => form({ years }).integer("years", 0, 60))).toBe("INVALID_NUMBER years 0-60");
    expect(problem(() => form({ total: "free" }).price("total"))).toBe("INVALID_PRICE total");
  });

  test("a price above the maximum is not called zero", () => {
    expect(form({ total: "1,000,000" }).price("total")).toBe(100_000_000);
    for (const total of ["1000000.01", "99999999999999999999"]) expect(problem(() => form({ total }).price("total"))).toBe("PRICE_TOO_HIGH total 1,000,000");
  });

  test("a name keeps nothing that nobody can see", () => {
    const name = (label: string) => form({ label }).line("label", 20);
    expect(name("\u0650\u0650\u0650\u0650\u0650A03")).toBe("A03");
    expect(name("\u200fA\u200b0\u0000 \u00a0 3\ufeff")).toBe("A0 3");
    expect(name("Shop\n1")).toBe("Shop 1");
    expect(name("Cafe\u0301")).toBe("Caf\u00e9");
    // Vowel marks on a letter can be seen.
    expect(name("شِقّة 1")).toBe("شِقّة 1");
    expect(problem(() => name("\u200b\u0650"))).toBe("REQUIRED label");
    expect(form({ labels: "A03, \u0650A03, A03\u200b, \u200b" }).labels("labels", 20)).toEqual(["A03"]);
  });

  test("the name of a unit has Latin digits, whatever the keyboard writes", () => {
    expect(form({ label: "محل ٢" }).label("label", 20)).toBe("محل 2");
    expect(form({ label: "۱۲" }).label("label", 20)).toBe("12");
    expect(problem(() => form({ label: " " }).label("label", 20))).toBe("REQUIRED label");
    expect(form({ labels: "2, ٢، ٣" }).labels("labels", 20)).toEqual(["2", "3"]);
    // Other texts stay the way they were typed.
    expect(form({ name: "برج ٢" }).line("name", 20)).toBe("برج ٢");
  });

  test("no field keeps characters that the database refuses", () => {
    expect(form({ note: "a\u0000b\u0007\n\tc" }).text("note", 10)).toBe("ab\n\tc");
    // Joiners shape letters and pictures in longer texts.
    expect(form({ note: "\u{1f468}\u200d\u{1f527}" }).text("note", 10)).toBe("\u{1f468}\u200d\u{1f527}");
    expect(form({ unit: "a\u0000b" }).id("unit")).toBe("ab");
    expect(form({ trades: ["a\u0000b", "\u0000"] }).ids("trades")).toEqual(["ab"]);
  });

  test("a required choice needs at least one answer", () => {
    expect(form({ trades: ["a", "b", "a"] }).someIds("trades")).toEqual(["a", "b"]);
    expect(problem(() => form({}).someIds("trades"))).toBe("CHOOSE_ONE trades");
    expect(form({}).ids("trades")).toEqual([]);
  });

  test("answers that are not on the form are refused", () => {
    expect(problem(() => form({ mode: "EVERYONE" }).choice("mode", ["INVITED", "PUBLIC"]))).toBe("INVALID_CHOICE mode");
    expect(problem(() => form({}).choice("mode", ["INVITED", "PUBLIC"]))).toBe("REQUIRED mode");
    expect(problem(() => form({}).id("requestId"))).toBe("NOT_FOUND");
  });

  test("lists accept both commas and new lines, without repeats", () => {
    expect(form({ labels: "1, 2، 3\n4,, 2 , Shop   A" }).labels("labels", 20)).toEqual(["1", "2", "3", "4", "Shop A"]);
    expect(problem(() => form({ labels: "1, much too long" }).labels("labels", 5))).toBe("TOO_LONG labels 5");
    expect(form({ labels: " , ، " }).labels("labels", 20)).toEqual([]);
    expect(problem(() => form({ labels: " , ، " }).someLabels("labels", 20))).toBe("REQUIRED labels");
  });

  test("a date means the whole day", () => {
    const date = form({ until: "2027-01-15" }).date("until");
    expect(date.toISOString()).toBe("2027-01-15T21:59:59.999Z");
    expect(problem(() => form({ until: "15/01/2027" }).date("until"))).toBe("INVALID_DATE until");
    expect(problem(() => form({ until: "" }).date("until"))).toBe("REQUIRED until");
  });
});
