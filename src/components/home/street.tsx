import type { FacadeBuilding } from "@/server/queries/properties";
import { Facade } from "../building/facade";

const MOST_BUILDINGS = 6;
const attention = (units: FacadeBuilding["units"]) => (units.some((unit) => unit.light === "lit") ? 2 : units.some((unit) => unit.light === "busy") ? 1 : 0);

type Props = {
  /** Buildings with all their units. */
  own?: FacadeBuilding[];
  /** Buildings of other people, of which this person knows only some units. */
  elsewhere?: FacadeBuilding[];
};

/** Buildings side by side. Those with something open stand first, so they are on screen without scrolling sideways. */
export function Street({ own = [], elsewhere = [] }: Props) {
  return [...own.map((building) => ({ building, partial: false })), ...elsewhere.map((building) => ({ building, partial: true }))]
    .sort((a, b) => attention(b.building.units) - attention(a.building.units))
    .slice(0, MOST_BUILDINGS)
    .map(({ building, partial }) => <Facade key={building.id} building={building} partial={partial} className="max-w-full shrink-0" />);
}
