import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import type { reviewsOf } from "@/server/queries/workers";

type Review = Awaited<ReturnType<typeof reviewsOf>>[number];

export function Reviews({ reviews }: { reviews: Review[] }) {
  const t = useTranslations("workers");
  const request = useTranslations("request");
  const locale = useLocale();
  return (
    <ul className="divide-y divide-line border-y border-line">
      {reviews.map((review) => (
        <li key={review.id} className="py-4">
          <p className="font-medium">{request("stars", { count: review.rating })}</p>
          {review.comment && (
            <p dir="auto" className="max-w-prose whitespace-pre-line">
              {review.comment}
            </p>
          )}
          <p className="text-sm text-muted">{t(review.by === "tenant" ? "byTenant" : "byOwner", { date: formatDate(review.createdAt, locale) })}</p>
        </li>
      ))}
    </ul>
  );
}
