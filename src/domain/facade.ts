import { latinDigits } from "./digits";

type UnitInBuilding = { label: string; type: "APARTMENT" | "SHOP"; floor: string | null };

const MAX_COLUMNS = 6;
/** Unit numbers the way people count: 2 before 10, and "Shop 1" after them. */
export const compareLabels = new Intl.Collator("en", { numeric: true }).compare;

/** Where a floor stands. People type "3", "٣", "ground" or "أرضي"; anything else, like "roof", goes on top. */
export function floorNumber(floor: string) {
  const text = latinDigits(floor).trim().toLowerCase();
  const number = /-?\d+/.exec(text);
  if (number) return Number(number[0]);
  if (/^(g|gf|ground.*|(ال)?[أا]رضي)$/.test(text)) return 0;
  if (/^(b|basement|(ال)?تسوية)$/.test(text)) return -1;
  return 1000;
}

/** Arranges units the way they stand in the building: top floor first, shops at street level. */
export function arrangeUnits<T extends UnitInBuilding>(units: T[]) {
  const sorted = [...units].sort((a, b) => compareLabels(a.label, b.label));
  const shops = sorted.filter((unit) => unit.type === "SHOP");
  const homes = sorted.filter((unit) => unit.type !== "SHOP");

  const byFloor = new Map<number, T[]>();
  for (const unit of homes) {
    if (!unit.floor?.trim()) continue;
    const floor = floorNumber(unit.floor);
    byFloor.set(floor, [...(byFloor.get(floor) ?? []), unit]);
  }
  const unknown = homes.filter((unit) => !unit.floor?.trim());
  const widest = Math.max(0, ...[...byFloor.values()].map((floor) => floor.length));
  const columns = Math.min(MAX_COLUMNS, Math.max(1, widest || Math.ceil(Math.sqrt(unknown.length))));

  // From the street up: units without a floor, then the floors in order.
  const rows: T[][] = [];
  for (const floor of [unknown, ...[...byFloor].sort(([a], [b]) => a - b).map(([, homesOnFloor]) => homesOnFloor)]) {
    for (let start = 0; start < floor.length; start += columns) rows.push(floor.slice(start, start + columns));
  }
  return { columns, floors: rows.reverse(), shops };
}

/** Which of twelve windows to use first, so that they look scattered. */
export const SCATTERED = [5, 2, 8, 11, 0, 7, 9, 3, 6, 1, 10, 4];

/** Arranges the few units somebody knows in a building of twelve windows and two shops. `null` is a window without a name. */
export function surroundUnits<T extends UnitInBuilding>(units: T[]): { columns: number; floors: (T | null)[][]; shops: (T | null)[] } {
  const shops = units.filter((unit) => unit.type === "SHOP");
  const homes = units.filter((unit) => unit.type !== "SHOP");
  if (homes.length > SCATTERED.length) return arrangeUnits(units);
  const windows = SCATTERED.map((_, index) => homes[SCATTERED.indexOf(index)] ?? null);
  return { columns: 4, floors: [0, 4, 8].map((start) => windows.slice(start, start + 4)), shops: [shops[0] ?? null, shops[1] ?? null, ...shops.slice(2)] };
}
