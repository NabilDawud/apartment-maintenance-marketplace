import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { isOpen, type Step } from "@/domain/request-flow";
import { isolate } from "@/i18n/names";
import type { RequestRow } from "@/server/queries/requests";
import { Plate } from "../ui/marks";
import { Row } from "../ui/rows";

type OpenStep = Exclude<Step, "closed" | "cancelled" | "rejected">;
type StepInfo = Pick<RequestRow, "status" | "step" | "mine" | "offers" | "lapsedOffers" | "lowestOffer" | "workerName" | "updatedAt" | "isLate">;

/** What a request is waiting for, in words, for the person who is looking at it. */
export function useStepText() {
  const t = useTranslations();
  const locale = useLocale();
  return (row: StepInfo) => {
    if (!isOpen(row.status)) return t("requests.updated", { status: t(`status.${row.status}`), date: formatDate(row.updatedAt, locale) });
    const step = row.step as OpenStep;
    const worker = isolate(row.workerName ?? "");
    return row.mine
      ? t(`steps.mine.${step}`, { count: row.offers || row.lapsedOffers, price: formatMoney(row.lowestOffer ?? 0, locale), worker })
      : t(`steps.other.${row.isLate ? "lateStart" : step}`, { worker });
  };
}

export function RequestRows({ rows }: { rows: RequestRow[] }) {
  const t = useTranslations();
  const locale = useLocale();
  const stepText = useStepText();
  return rows.map((row) => (
    <Row
      key={row.id}
      href={`/requests/${row.id}`}
      mark={<Plate>{row.unit.label}</Plate>}
      title={row.title}
      urgent={row.urgency === "URGENT" && isOpen(row.status)}
      place={t("requests.place", { building: isolate(row.unit.building.name), unit: isolate(row.unit.label) })}
      light={row.mine ? "lit" : isOpen(row.status) ? "busy" : "dark"}
      step={
        <>
          {stepText(row)}
          {isOpen(row.status) && <span className="block text-sm text-muted">{t("requests.since", { date: formatDate(row.since, locale) })}</span>}
        </>
      }
      action={row.mine ? t(`steps.action.${row.step as OpenStep}`) : undefined}
    />
  ));
}
