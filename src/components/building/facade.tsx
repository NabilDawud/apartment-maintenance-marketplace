import { useTranslations } from "next-intl";
import { arrangeUnits } from "@/domain/facade";
import type { FacadeBuilding, FacadeUnit } from "@/server/queries/properties";
import { Building } from "./building";
import { Window } from "./window";

type Props = {
  building: Pick<FacadeBuilding, "name" | "units">;
  className?: string;
  /** Also link the dark windows, to the unit's details. */
  linkAll?: boolean;
};

// Tall buildings get lower windows, so that they fit on a screen.
const TALL = 6;

/** A real building with its real units. Lit windows lead to what is waiting there. */
export function Facade({ building, className, linkAll }: Props) {
  const t = useTranslations("home");
  const units = useTranslations("requests");
  const { columns, floors, shops } = arrangeUnits(building.units);
  const tall = floors.length > TALL;
  const render = (unit: FacadeUnit) => (
    <Window
      key={unit.id}
      label={tall ? undefined : unit.label}
      light={unit.light}
      shop={unit.type === "SHOP"}
      href={unit.light === "dark" && !linkAll ? undefined : unit.href}
      title={unit.light === "lit" ? t("windowLit", { unit: unit.label }) : unit.light === "busy" ? t("windowBusy", { unit: unit.label }) : linkAll ? units("unit", { unit: unit.label }) : undefined}
    />
  );
  return (
    <div role="group" aria-label={t("facade", { building: building.name })} className={className}>
      <Building columns={columns} floors={floors.map((floor) => floor.map(render))} shops={shops.map(render)} sign={building.name} small className={tall ? "[--window:1.75rem]" : "[--window:2.9rem]"} />
    </div>
  );
}

// Which of twelve windows light up first, so that they look scattered.
const order = [5, 2, 8, 11, 0, 7, 9, 3, 6, 1, 10, 4];

/** A building without names: as many lit windows as things waiting. For decoration only. */
export function PlainFacade({ lit = 0, busy = 0, unit, className }: { lit?: number; busy?: number; unit?: string; className?: string }) {
  const lights = Array.from({ length: 12 }, (_, index) => {
    const turn = order.indexOf(index);
    return turn < lit ? "lit" : turn < lit + busy ? "busy" : "dark";
  });
  return (
    <div aria-hidden>
      <Building
        columns={4}
        small={!className}
        className={className ?? "[--window:2.1rem] lg:[--window:2.9rem]"}
        floors={[0, 4, 8].map((start) => lights.slice(start, start + 4).map((light, index) => <Window key={start + index} light={light} label={start + index === order[0] ? unit : undefined} />))}
        shops={[<Window key="1" light="dark" shop />, <Window key="2" light="dark" shop />]}
      />
    </div>
  );
}
