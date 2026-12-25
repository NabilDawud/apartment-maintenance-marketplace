import { Star } from "lucide-react";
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

export function Urgent() {
  const t = useTranslations("ui");
  return <span className="rounded-plate bg-bad-wash px-2 py-0.5 text-sm font-semibold text-bad">{t("urgent")}</span>;
}

export function Rating({ rating, ratings }: { rating: number | null; ratings: number }) {
  const t = useTranslations("workers");
  if (rating === null) return <span className="text-muted">{t("noRating")}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Star aria-hidden className="size-4 fill-ink" />
      {t("rating", { rating: rating.toFixed(1), count: ratings })}
    </span>
  );
}
