import { useTranslations } from "next-intl";
import { dateInput, furthestDay, isDayPassed, upcomingDays } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { agorotToInput } from "@/domain/money";
import { submitOffer } from "@/server/actions/tenders";
import type { TenderDetails } from "@/server/queries/tenders";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { TextArea, TextField } from "../ui/fields";

const DEFAULT_VALID_DAYS = 14;

/** Sends an offer, or changes the one that was sent. */
export function OfferForm({ tenderId, offer }: { tenderId: string; offer: TenderDetails["offer"] }) {
  const t = useTranslations("tenders");
  const now = new Date();
  const days = upcomingDays(now);
  const dayPassed = Boolean(offer?.proposedDate && isDayPassed(offer.proposedDate, now));
  const validUntil = offer && offer.validUntil > now && offer.validUntil <= furthestDay(now) ? offer.validUntil : new Date(now.getTime() + DEFAULT_VALID_DAYS * 86_400_000);
  return (
    <ActionForm action={submitOffer} fields={{ tenderId }} keep className="grid gap-6">
      <TextField name="total" label={t("total")} hint={t("totalHint")} inputMode="decimal" autoComplete="off" maxLength={20} dir="ltr" defaultValue={offer ? agorotToInput(offer.totalAgorot) : ""} className="max-w-xs rtl:[&_input]:text-end" />
      <TextArea name="scope" label={t("scope")} rows={3} maxLength={limits.scope} defaultValue={offer?.scopeInclusions} />
      <TextArea name="assumptions" label={t("assumptions")} hint={t("assumptionsHint")} optional rows={2} maxLength={limits.scope} defaultValue={offer?.assumptions ?? ""} />
      <div className="grid gap-6 sm:grid-cols-2 sm:items-end">
        <TextField name="proposedDate" type="date" {...days} label={t("proposedDate")} hint={dayPassed && t("dayPassed")} optional defaultValue={offer?.proposedDate ? dateInput(offer.proposedDate) : ""} />
        <TextField name="duration" label={t("duration")} hint={t("durationHint")} optional maxLength={limits.duration} defaultValue={offer?.duration ?? ""} />
      </div>
      <TextField name="validUntil" type="date" {...days} label={t("validUntil")} defaultValue={dateInput(validUntil)} className="max-w-xs" />
      <SubmitButton className="justify-self-start">{t(offer ? "update" : "send")}</SubmitButton>
    </ActionForm>
  );
}
