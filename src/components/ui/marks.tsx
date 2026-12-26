import { DoorOpen, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Light as LightState } from "@/server/queries/properties";

/** The small window beside a status. The text next to it says the same, so it is hidden from screen readers. */
export function Light({ state, className = "" }: { state: LightState; className?: string }) {
  return <span aria-hidden className={`light ${className}`} data-light={state} />;
}

const LONG_NAME = 7;

export function Plate({ children }: { children: string }) {
  return (
    <span dir="auto" className={`plate ${children.length >= LONG_NAME ? "plate-sm" : ""}`}>
      {children}
    </span>
  );
}

/** The sign of a place: the unit's name, or the front door for the shared parts. The place is written next to it, so the door has no name of its own. */
export function PlacePlate({ unit }: { unit: { label: string } | null }) {
  if (unit) return <Plate>{unit.label}</Plate>;
  return (
    <span aria-hidden className="plate">
      <DoorOpen className="size-6" />
    </span>
  );
}

export function Urgent() {
  const t = useTranslations("ui");
  return <span className="rounded-plate bg-bad-wash px-2 py-0.5 text-sm font-semibold text-bad">{t("urgent")}</span>;
}

/** The same for parts of a page that get finished texts. */
export function RatingText({ text, none }: { text: string | null; none: string }) {
  if (text === null) return <span className="text-muted">{none}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Star aria-hidden className="size-4 fill-ink" />
      {text}
    </span>
  );
}

export function Rating({ rating, ratings }: { rating: number | null; ratings: number }) {
  const t = useTranslations("workers");
  return <RatingText text={rating === null ? null : t("rating", { rating: rating.toFixed(1), count: ratings })} none={t("noRating")} />;
}
