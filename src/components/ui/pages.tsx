import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { ButtonLink } from "./button";

/** The page asked for in the address (`?page=2`). Anything that is not a page number is the first page. */
export const pageNumber = (typed: string | string[] | undefined) => Math.min(1000, Math.max(1, Number.parseInt(String(typed), 10) || 1));

type Props = { page: number; hasMore: boolean; /** The address of another page of the same list. */ link: (toPage: number) => ComponentProps<typeof ButtonLink>["href"] };

/** Links to the newer and the older part of a long list. */
export function Pages({ page, hasMore, link }: Props) {
  const t = useTranslations("ui");
  if (page === 1 && !hasMore) return null;
  return (
    <nav aria-label={t("pages")} className="mt-6 flex gap-3">
      {page > 1 && (
        <ButtonLink href={link(page - 1)} look="secondary">
          {t("previous")}
        </ButtonLink>
      )}
      {hasMore && (
        <ButtonLink href={link(page + 1)} look="secondary">
          {t("next")}
        </ButtonLink>
      )}
    </nav>
  );
}
