import { expect, test } from "vitest";
import { floorToShow, readFloor } from "@/domain/floors";

test.each([
  ["3", 3], ["٣", 3], ["10", 10], ["0", 0], ["-1", -1], ["1-", -1], ["1st", 1], ["Floor 2", 2], ["الطابق ٤", 4],
  ["first", 1], ["Second floor", 2], ["the third floor", 3], ["Tenth", 10], ["twelfth", 12],
  ["الأول", 1], ["اول", 1], ["الثاني", 2], ["ثاني", 2], ["الطابق الثالث", 3], ["الدور الرابع", 4], ["الطابق الخامس", 5], ["السادس", 6], ["سابع", 7], ["الثامن", 8], ["التاسع", 9], ["العاشر", 10],
  ["الحادي عشر", 11], ["الثاني عشر", 12], ["الطابق الثّالث", 3],
  ["ground", 0], ["Ground floor", 0], ["G", 0], ["GF", 0], ["أرضي", 0], ["الارضي", 0], ["الطابق الأرضي", 0],
  ["mezzanine", 0.5], ["ميزانين", 0.5],
  ["basement", -1], ["B", -1], ["B1", -1], ["b2", -2], ["basement 2", -2], ["Second basement", -2], ["cellar", -1], ["قبو", -1], ["القبو", -1], ["تسوية", -1], ["التسوية الثانية", -2], ["تسوية ٢", -2], ["بدروم", -1], ["تحت الأرض", -1],
])("“%s” is floor %d", (typed, number) => {
  expect(readFloor(typed)).toEqual({ number, isClear: true });
});

test("a number between other words still says where the floor is", () => {
  for (const [typed, number] of [["3, on the left", 3], ["A3", 3], ["12-13", 12], ["الثالث يمين", 3]] as const) expect(readFloor(typed)).toEqual({ number, isClear: false });
});

test("everything else is no floor with a number", () => {
  for (const typed of ["roof", "سطح", "الأخير", "penthouse", "-", " "]) expect(readFloor(typed), typed).toBeNull();
});

test("a floor is shown as a number when that says the same, and in the owner's words otherwise", () => {
  for (const [typed, shown] of [["3", 3], ["٣", 3], ["0", 0], ["-1", -1], ["الطابق الثالث", 3], ["Second floor", 2], ["ground", null], ["قبو", null], ["B1", null], ["roof", null], ["3, on the left", null]] as const) expect(floorToShow(typed), typed).toBe(shown);
});
