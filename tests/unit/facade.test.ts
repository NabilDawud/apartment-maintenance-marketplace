import { describe, expect, test } from "vitest";
import { arrangeUnits, surroundUnits } from "@/domain/facade";

const home = (label: string, floor: string | null = null) => ({ label, floor, type: "APARTMENT" as const });
const shop = (label: string) => ({ label, floor: null, type: "SHOP" as const });
const labels = (floors: { label: string }[][]) => floors.map((floor) => floor.map((unit) => unit.label));

describe("a building's front", () => {
  test("floors stand in order, whichever way they were typed, with shops at the street", () => {
    const { columns, floors, shops } = arrangeUnits([shop("Shop 2"), home("3", "٢"), home("1", "ground"), home("4", "2"), home("2", "1"), home("9", "roof"), home("10", "10"), shop("Shop 1")]);
    expect(labels(floors)).toEqual([["9"], ["10"], ["3", "4"], ["2"], ["1"]]);
    expect(shops.map((unit) => unit.label)).toEqual(["Shop 1", "Shop 2"]);
    expect(columns).toBe(2);
  });

  test("units without a floor fill the building from the bottom", () => {
    const { columns, floors } = arrangeUnits(Array.from({ length: 12 }, (_, index) => home(String(index + 1))));
    expect(columns).toBe(4);
    expect(labels(floors)).toEqual([["9", "10", "11", "12"], ["5", "6", "7", "8"], ["1", "2", "3", "4"]]);
  });

  test("a wide floor continues in a second row, and an empty building has no floors", () => {
    expect(labels(arrangeUnits(Array.from({ length: 8 }, (_, index) => home(String(index + 1), "1"))).floors)).toEqual([["7", "8"], ["1", "2", "3", "4", "5", "6"]]);
    expect(arrangeUnits([])).toEqual({ columns: 1, floors: [], shops: [] });
  });
});

describe("a building of which only some units are known", () => {
  const known = (units: ({ label: string } | null)[]) => units.flatMap((unit) => unit?.label ?? []);

  test("has twelve windows and two shops, and the known units are among them", () => {
    const { columns, floors, shops } = surroundUnits([home("A1"), shop("Bakery"), home("A2")]);
    expect(columns).toBe(4);
    expect(floors.map((floor) => floor.length)).toEqual([4, 4, 4]);
    expect(known(floors.flat()).sort()).toEqual(["A1", "A2"]);
    expect(shops).toHaveLength(2);
    expect(known(shops)).toEqual(["Bakery"]);
  });

  test("leaves nobody out when more units are known than it has windows", () => {
    const { floors, shops } = surroundUnits([...Array.from({ length: 13 }, (_, index) => home(String(index + 1))), shop("a"), shop("b"), shop("c")]);
    expect(known(floors.flat())).toHaveLength(13);
    expect(known(shops)).toHaveLength(3);
  });
});
