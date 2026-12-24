import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/domain/dates";
import { stageOf, stages } from "@/domain/request-flow";
import type { RequestDetails } from "@/server/queries/requests";

/** How far a request has come: six stages with their dates. Phones show the name of the current one. */
export function StageStrip({ request }: { request: Pick<RequestDetails, "status" | "mine" | "times"> }) {
  const t = useTranslations("stages");
  const locale = useLocale();
  const finished = request.status === "CLOSED";
  const now = stages.indexOf(stageOf(request.status));
  const bar = (index: number) => (index < now || finished ? "bg-plate" : index > now ? "bg-line" : request.mine ? "bg-lamp" : "bg-pale");
  const date = (index: number) => {
    const at = index <= now ? request.times[stages[index]] : null;
    return at && formatDate(at, locale);
  };
  return (
    <div>
      <ol aria-label={t("label")} className="grid grid-cols-6 gap-1.5 sm:gap-2.5">
        {stages.map((stage, index) => (
          <li key={stage} aria-current={index === now ? "step" : undefined} className="min-w-0">
            <span aria-hidden className={`block h-2 rounded-[2px] ${bar(index)}`} />
            <span className={`mt-2 block text-sm leading-snug max-sm:sr-only ${index === now ? "font-semibold" : index < now ? "" : "text-muted"}`}>{t(stage)}</span>
            {date(index) && <span className="block text-sm leading-snug text-muted max-sm:sr-only">{date(index)}</span>}
          </li>
        ))}
      </ol>
      <p aria-hidden className="mt-2 text-sm sm:hidden">
        <span className="font-semibold">{t(stages[now])}</span> <span className="text-muted">{date(now)}</span>
      </p>
    </div>
  );
}
