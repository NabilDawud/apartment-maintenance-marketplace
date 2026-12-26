import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { dateInput, formatDate, upcomingDays } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { isolate } from "@/i18n/names";
import { Link } from "@/i18n/navigation";
import { awardOffer, changeTender, closeTender } from "@/server/actions/tenders";
import type { OfferDetails, OpenRound } from "@/server/queries/requests";
import { ActionDialog } from "../ui/dialog";
import { CheckField, TextField } from "../ui/fields";
import { Rating } from "../ui/marks";
import { Messages } from "../ui/messages";
import { WorkerChoices, type Candidate } from "./worker-choices";

type OfferField = "totalAgorot" | "scopeInclusions" | "assumptions" | "duration" | "proposedDate" | "validUntil";

/** Who is asked when a round is open to everyone: the area of the building, and something the owner should know about it. */
export type Everyone = { region: string | null; hint: string | null };

/** Offers under each other with their prices and dates in columns, cheapest first. */
export function Offers({ round, moreWorkers, everyone, hasTenant }: { round: OpenRound; /** Approved workers who were not asked yet. */ moreWorkers: Candidate[]; everyone: Everyone; hasTenant: boolean }) {
  const t = useTranslations("tender");
  const workers = useTranslations("workers");
  const locale = useLocale();
  return (
    <section id="offers">
      <h2 className="text-section">{t("offers")}</h2>
      <p className="mt-1 text-muted">
        {round.isPublic ? (everyone.region ? t("publicNowNear", { area: everyone.region }) : t("publicNow")) : t("invitedNow", { count: round.invited.length })}
        <br />
        {round.deadline ? t("until", { date: formatDate(round.deadline, locale) }) : t("noDeadline")}
      </p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-3">
        <ActionDialog label={t("change")} title={t("changeTitle")} action={changeTender} fields={{ tenderId: round.id }} submit={useTranslations("ui")("save")}>
          {!round.isPublic && moreWorkers.length > 0 && <WorkerChoices legend={t("who")} workers={moreWorkers} noRating={workers("noRating")} />}
          {!round.isPublic && <CheckField name="openToAll" label={everyone.region ? t("openToAllNear", { area: everyone.region }) : t("openToAll")} hint={everyone.hint} />}
          <TextField name="deadline" type="date" {...upcomingDays()} defaultValue={round.deadline ? dateInput(round.deadline) : ""} label={t("deadline")} optional />
        </ActionDialog>
        <ActionDialog className="-ms-2" label={t("stop")} look="quietDanger" title={t("stopTitle")} text={t("stopText")} action={closeTender} fields={{ tenderId: round.id }} submit={t("stop")} submitLook="danger" />
      </div>
      {round.offers.length === 0 ? (
        <p className="mt-5 border-y border-line py-6 text-muted">{t("none")}</p>
      ) : (
        <div className="@container mt-5">
          <ul className="grid gap-4 @min-[43rem]:grid-cols-[minmax(0,1fr)_auto_auto_auto] @min-[43rem]:gap-x-0">
            {round.offers.map((offer) => (
              <Offer key={offer.id} offer={offer} isLate={round.isLate} hasTenant={hasTenant} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Offer({ offer, isLate, hasTenant }: { offer: OfferDetails; isLate: boolean; hasTenant: boolean }) {
  const t = useTranslations("tender");
  const ui = useTranslations("ui");
  const locale = useLocale();
  const price = formatMoney(offer.totalAgorot, locale);
  const day = offer.proposedDate ? formatDate(offer.proposedDate, locale) : "–";
  const names = { worker: isolate(offer.workerName), price };
  const changed = (offer.updatedFields as OfferField[]).filter((field) => t.has(`field.${field}`)).map((field) => t(`field.${field}`));
  const problem = !offer.isAvailable ? t("unavailable") : offer.isExpired ? t(isLate ? "expiredLate" : "expired") : null;
  return (
    <li className="rounded-control border border-line bg-white p-5 @lg:p-6 @min-[43rem]:col-span-full @min-[43rem]:grid @min-[43rem]:grid-cols-subgrid @min-[43rem]:items-start @min-[43rem]:gap-x-0">
      <div className="min-w-0 @min-[43rem]:pe-6">
        <h3 className="text-item">
          {offer.hasPage ? (
            <Link href={`/workers/${offer.workerId}`} className="-my-2 inline-block py-2 underline decoration-plate/30 underline-offset-4 hover:decoration-plate">
              {offer.workerName}
            </Link>
          ) : (
            offer.workerName
          )}
        </h3>
        <p className="text-sm">
          <Rating {...offer.record} />
        </p>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 @md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] @min-[43rem]:contents">
        <Fact label={t("price")} strong>
          {price}
        </Fact>
        <Fact label={t("date")}>{offer.isDayPassed ? ui("passed", { date: day }) : day}</Fact>
        <Fact label={t("duration")}>{offer.duration ?? "–"}</Fact>
      </dl>
      <div className="mt-4 border-t border-line pt-4 @min-[43rem]:col-span-full">
        <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
          <Text label={t("includes")}>{offer.scopeInclusions}</Text>
          {offer.assumptions && <Text label={t("conditions")}>{offer.assumptions}</Text>}
        </div>
        {changed.length > 0 && <p className="mt-3 text-sm text-muted">{t("changed", { fields: changed.join(locale === "ar" ? "، " : ", ") })}</p>}
        {offer.isDayPassed && !problem && <p className="mt-4 font-medium">{t("dayPassed")}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          {problem ? (
            <p className="font-medium text-bad">{problem}</p>
          ) : (
            <>
              <ActionDialog
                label={t("choose")}
                look="primary"
                title={t("chooseTitle", names)}
                text={t(hasTenant ? "chooseText" : "chooseTextNoTenant", names)}
                action={awardOffer}
                fields={{ offerId: offer.id, version: offer.version }}
                submit={t("chooseAction", names)}
              />
              <span className="text-sm text-muted">{t("validUntil", { date: formatDate(offer.validUntil, locale) })}</span>
            </>
          )}
        </div>
        <details className="group mt-3 border-t border-line pt-1">
          <summary className="flex min-h-11 list-none items-center gap-2 font-medium text-plate [&::-webkit-details-marker]:hidden">
            {t("messages", { count: offer.messages.length })}
            <ChevronDown aria-hidden className="size-5 transition-transform group-open:rotate-180" />
          </summary>
          <div className="pb-1 pt-2">
            <Messages offerId={offer.id} messages={offer.messages} canWrite />
          </div>
        </details>
      </div>
    </li>
  );
}

function Fact({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`min-w-0 @min-[43rem]:max-w-44 @min-[43rem]:border-s @min-[43rem]:border-line @min-[43rem]:px-5 @min-[43rem]:last:pe-0 ${strong ? "@max-md:col-span-full" : ""}`}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={strong ? "whitespace-nowrap font-display text-item font-bold" : ""}>{children}</dd>
    </div>
  );
}

function Text({ label, children }: { label: string; children: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted">{label}</p>
      <p dir="auto" className="whitespace-pre-line wrap-anywhere">
        {children}
      </p>
    </div>
  );
}
