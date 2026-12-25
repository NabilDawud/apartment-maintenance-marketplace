import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { isolate } from "@/i18n/names";
import { Link } from "@/i18n/navigation";
import { showRating } from "@/server/actions/people";
import type { PersonDetails } from "@/server/queries/people";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { HiddenNote, HideRating } from "./hide";

/** For administrators: every rating of a worker with its author, also hidden ones. */
export function Ratings({ ratings }: { ratings: PersonDetails["ratings"] }) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <ul className="divide-y divide-line border-y border-line">
      {ratings.map(({ id, by, rating, comment, author, createdAt, isHidden, hiddenReason }) => (
        <li key={id} className="py-4">
          <p className="font-medium">{t("request.stars", { count: rating })}</p>
          {comment && (
            <p dir="auto" className="max-w-prose whitespace-pre-line wrap-anywhere">
              {comment}
            </p>
          )}
          <p className="text-sm text-muted">
            <Link href={`/people/${author.id}`} className="-mx-1 inline-flex min-h-11 items-center px-1 underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink">
              {t("ui.byline", { name: isolate(author.name), date: formatDate(createdAt, locale) })}
            </Link>
          </p>
          {isHidden && <HiddenNote reason={hiddenReason} />}
          {isHidden ? (
            <ActionForm action={showRating} fields={{ ratingId: id, by }}>
              <SubmitButton look="quiet" className="-ms-2">
                {t("people.showRating")}
              </SubmitButton>
            </ActionForm>
          ) : (
            <HideRating ratingId={id} by={by} />
          )}
        </li>
      ))}
    </ul>
  );
}
