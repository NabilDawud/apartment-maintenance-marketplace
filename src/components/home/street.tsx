import { useTranslations } from "next-intl";
import type { FacadeBuilding } from "@/server/queries/properties";
import { Facade } from "../building/facade";
import { ButtonLink } from "../ui/button";

const MOST_BUILDINGS = 6;

function attention({ units, shared }: FacadeBuilding) {
  const lights = [shared, ...units].map((place) => place?.light);
  return lights.includes("lit") ? 2 : lights.includes("busy") ? 1 : 0;
}

type Props = {
  /** Buildings with all their units. */
  own?: FacadeBuilding[];
  /** Buildings of other people, of which this person knows only some units. */
  elsewhere?: FacadeBuilding[];
};

/** Buildings side by side. Those with something open stand first, so they are on screen without scrolling sideways. */
export function Street({ own = [], elsewhere = [] }: Props) {
  const t = useTranslations("home");
  const all = [...own.map((building) => ({ building, partial: false })), ...elsewhere.map((building) => ({ building, partial: true }))].sort((a, b) => attention(b.building) - attention(a.building));
  const more = all.length - MOST_BUILDINGS;
  return (
    <>
      {all.slice(0, MOST_BUILDINGS).map(({ building, partial }) => (
        <Facade key={building.id} building={building} partial={partial} className="max-w-full shrink-0" />
      ))}
      {more > 0 && (
        <ButtonLink href="/properties" look="onDusk" className="mb-6 shrink-0 self-center">
          {t("moreBuildings", { count: more })}
        </ButtonLink>
      )}
    </>
  );
}
