import { useTranslations } from "next-intl";
import { arrangeUnits, SCATTERED, surroundUnits } from "@/domain/facade";
import type { FacadeBuilding, FacadeUnit } from "@/server/queries/properties";
import { Building } from "./building";
import { Door, Window } from "./window";

type Props = {
  building: Pick<FacadeBuilding, "name" | "units" | "shared">;
  className?: string;
  /** Only some of the units are known. The other windows have no name. */
  partial?: boolean;
  /** Also link the dark windows, to the unit's details. */
  linkAll?: boolean;
};

// Tall buildings get lower windows, so that they fit on a screen.
const TALL = 6;
const DRAWN = "[--window:2.1rem] lg:[--window:2.9rem]";

/** A real building with its real units. Lit windows lead to what is waiting there. */
export function Facade({ building, className, partial, linkAll }: Props) {
  const t = useTranslations("home");
  const units = useTranslations("requests");
  const { columns, floors, shops } = partial ? surroundUnits(building.units) : arrangeUnits(building.units);
  const tall = floors.length > TALL;
  const { shared } = building;
  const door = shared && (
    <Door
      light={shared.light}
      href={shared.light === "dark" && !linkAll ? undefined : shared.href}
      title={shared.light === "dark" ? (linkAll ? units("shared") : undefined) : t(shared.light === "lit" ? "doorLit" : "doorBusy", { building: building.name })}
    />
  );
  const named = (unit: FacadeUnit) => (
    <Window
      key={unit.id}
      label={tall ? undefined : unit.label}
      light={unit.light}
      shop={unit.type === "SHOP"}
      href={unit.light === "dark" && !linkAll ? undefined : unit.href}
      title={unit.light === "lit" ? t("windowLit", { unit: unit.label }) : unit.light === "busy" ? t("windowBusy", { unit: unit.label }) : linkAll ? units("unit", { unit: unit.label }) : undefined}
    />
  );
  const window = (unit: FacadeUnit | null, index: number) => (unit ? named(unit) : <Window key={index} light="dark" />);
  const shop = (unit: FacadeUnit | null, index: number) => (unit ? named(unit) : <Window key={index} light="dark" shop />);
  return (
    <div role="group" aria-label={t("facade", { building: building.name })} className={className}>
      <Building
        columns={columns}
        floors={floors.map((floor) => floor.map(window))}
        shops={shops.map(shop)}
        door={door ?? undefined}
        sign={building.name}
        small
        className={tall ? "[--window:1.75rem]" : partial ? DRAWN : "[--window:2.9rem]"}
      />
    </div>
  );
}

/** A building without names: as many lit windows as things waiting. For decoration only. */
export function PlainFacade({ lit = 0, busy = 0, className }: { lit?: number; busy?: number; className?: string }) {
  const lights = SCATTERED.map((_, index) => {
    const turn = SCATTERED.indexOf(index);
    return turn < lit ? "lit" : turn < lit + busy ? "busy" : "dark";
  });
  return (
    <div aria-hidden>
      <Building
        columns={4}
        small={!className}
        className={className ?? DRAWN}
        floors={[0, 4, 8].map((start) => lights.slice(start, start + 4).map((light, index) => <Window key={index} light={light} />))}
        shops={[<Window key="1" light="dark" shop />, <Window key="2" light="dark" shop />]}
      />
    </div>
  );
}
