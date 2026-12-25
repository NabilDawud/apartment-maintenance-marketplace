/** What a request is about: a unit, or the shared parts of a building, such as the stairs, the roof or the lift. */
export type Place = { unitId: string } | { buildingId: string };

/** The place as the value of a form field. */
export const placeValue = (place: Place) => ("unitId" in place ? `unit:${place.unitId}` : `building:${place.buildingId}`);

export function parsePlace(value: string): Place | null {
  const [kind, id] = value.split(":");
  if (!id) return null;
  return kind === "unit" ? { unitId: id } : kind === "building" ? { buildingId: id } : null;
}
