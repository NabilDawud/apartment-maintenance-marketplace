import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { isolate, nameIn } from "@/i18n/names";
import type { TenderRow } from "@/server/queries/tenders";
import { CategoryIcon } from "../ui/category-icon";
import { Row } from "../ui/rows";

export function TradeMark({ code }: { code: string }) {
  return (
    <span className="plate">
      <CategoryIcon code={code} />
    </span>
  );
}

/** Jobs a worker can offer on. They show the trade and the area; the address comes after the choice. */
export function TenderRows({ rows, kind }: { rows: TenderRow[]; kind: "fresh" | "sent" | "declined" }) {
  const t = useTranslations();
  const locale = useLocale();
  return rows.map((row) => (
    <Row
      key={row.id}
      href={`/tenders/${row.id}`}
      mark={<TradeMark code={row.category.code} />}
      title={row.title}
      urgent={row.urgency === "URGENT"}
      place={
        <>
          {nameIn(locale, row.category)}. {t("tenders.area", { area: isolate(row.area) })}
        </>
      }
      light={kind === "fresh" ? "lit" : kind === "sent" ? "busy" : "dark"}
      step={
        <>
          {row.offer && (kind === "sent" || row.isExpired) ? `${t(row.isExpired ? "tenders.expired" : "tenders.yourOffer", { price: formatMoney(row.offer.totalAgorot, locale) })}. ` : ""}
          {row.isLate ? t("tenders.late") : row.deadline ? t("tenders.until", { date: formatDate(row.deadline, locale) }) : kind === "fresh" && !row.isExpired ? t("home.workerInvitationOpen") : t("tender.noDeadline")}
        </>
      }
      action={kind === "fresh" ? t(row.isExpired ? "tenders.update" : "home.workerInvitationAction") : undefined}
    />
  ));
}
