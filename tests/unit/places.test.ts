import { expect, test } from "vitest";
import { parsePlace, placeValue } from "@/domain/places";

test("a place in the form is a unit, or the shared parts of a building", () => {
  for (const place of [{ unitId: "u1" }, { buildingId: "b1" }]) expect(parsePlace(placeValue(place))).toEqual(place);
  expect(placeValue({ unitId: "u1" })).not.toBe(placeValue({ buildingId: "u1" }));
});

test("anything else is not a place", () => {
  for (const value of ["", "u1", "unit:", "building:", "street:1", "unit", ":1"]) expect(parsePlace(value), value).toBeNull();
});
