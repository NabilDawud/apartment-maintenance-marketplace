import { cache } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Page, Panel, Section } from "@/components/shell/page";
import { Photos } from "@/components/requests/photos";
import { OfferForm } from "@/components/tenders/offer-form";
import { TradeMark } from "@/components/tenders/rows";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ButtonLink } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/dialog";
import { Light, Urgent } from "@/components/ui/marks";
import { Messages } from "@/components/ui/messages";
import { formatDate } from "@/domain/dates";
import { formatMoney } from "@/domain/money";
import { isolate, nameIn } from "@/i18n/names";
import { declineTender, withdrawOffer } from "@/server/actions/tenders";
import { tenderDetails } from "@/server/queries/tenders";
import { requireViewer } from "@/server/session";

const load = cache(async (id: string) => {
  const viewer = await requireViewer("WORKER");
  const tender = await tenderDetails(viewer, id);
  if (!tender) notFound();
  return tender;
});

export async function generateMetadata({ params }: PageProps<"/[locale]/tenders/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).title };
}

export default async function TenderPage({ params }: PageProps<"/[locale]/tenders/[id]">) {
  const tender = await load((await params).id);
  const [t, round, home, locale] = await Promise.all([getTranslations("tenders"), getTranslations("tender"), getTranslations("home"), getLocale()]);
  const { offer, result } = tender;
  const until = tender.deadline ? t("until", { date: formatDate(tender.deadline, locale) }) : round("noDeadline");
  const price = offer && { price: formatMoney(offer.totalAgorot, locale) };
  const isRunning = result === "open" && !tender.isLate;
  const hasDeclined = isRunning && !offer && tender.response === "DECLINED";
  const status =
    result === "takenBack" || result === "givenBack" ? t(result)
    : result === "chosen" ? t("chosen")
    : result === "notChosen" ? t("notChosen")
    : result === "closed" ? t("closed")
    : tender.isLate ? t("late")
    : price ? t(tender.isExpired ? "expired" : "yourOffer", price)
    : hasDeclined ? t("youDeclined")
    : tender.isApproved ? home("workerInvitationOpen")
    : t("notApproved");
  const isMyTurn = result === "chosen" || (tender.canOffer && !hasDeclined && (!offer || tender.isExpired));

  return (
    <Page
      narrow
      back={{ href: "/tenders", label: t("title") }}
      title={
        <span className="flex flex-wrap items-start gap-4">
          <TradeMark code={tender.category.code} />
          <span dir="auto" className="min-w-0 flex-1 basis-28">
            {tender.title}
          </span>
        </span>
      }
      intro={tender.urgency === "URGENT" && <Urgent />}
    >
      <section className={`rounded-control border p-5 sm:p-7 ${isMyTurn ? "border-lamp bg-lamp-wash" : "border-line bg-white"}`}>
        <div className="flex items-start gap-4">
          <Light state={isMyTurn ? "lit" : isRunning && !hasDeclined ? "busy" : "dark"} className="mt-2 origin-top scale-125" />
          <div className="min-w-0">
            <h2 className="text-section">{status}</h2>
            {tender.endReason && (
              <p dir="auto" className="mt-1.5 whitespace-pre-line wrap-anywhere">
                {tender.endReason}
              </p>
            )}
            {tender.canOffer && tender.isExpired && <p className="mt-1.5">{t("expiredText")}</p>}
            {hasDeclined && <p className="mt-1.5">{t(tender.isApproved ? "youDeclinedText" : "notApproved")}</p>}
            {isRunning && !tender.isApproved && offer && <p className="mt-1.5">{t("onHold")}</p>}
            {isRunning && <p className="mt-1.5">{until}</p>}
            {isRunning && !tender.isApproved && (
              <ButtonLink href="/profile" className="mt-5">
                {t("openProfile")}
              </ButtonLink>
            )}
            {tender.jobId && (
              <ButtonLink href={`/requests/${tender.jobId}`} className="mt-5">
                {t("chosenAction")}
              </ButtonLink>
            )}
          </div>
        </div>
      </section>

      {tender.brief !== null && (
        <Section title={t("job")} className="mt-12!">
          <p dir="auto" className="whitespace-pre-line wrap-anywhere">
            {tender.brief}
          </p>
          <Photos photos={tender.photos} />
          <p className={`${tender.photos.length ? "mt-5" : "mt-3"} text-muted`}>
            {nameIn(locale, tender.category)}. {t("area", { area: isolate(tender.area) })}
          </p>
          {result === "open" && <p className="text-muted">{t("privacy")}</p>}
        </Section>
      )}

      {tender.canOffer && (
        <Section title={t("offerTitle")}>
          <Panel>
            <OfferForm key={offer?.id ?? "new"} tenderId={tender.id} offer={offer} />
          </Panel>
          <div className="mt-3 flex flex-wrap gap-3">
            {offer ? (
              <ActionDialog className="-ms-2" look="quietDanger" label={t("withdraw")} title={t("withdrawTitle")} text={t("withdrawText")} action={withdrawOffer} fields={{ tenderId: tender.id }} submit={t("withdraw")} submitLook="danger" />
            ) : (
              !hasDeclined && (
                <ActionForm action={declineTender} fields={{ tenderId: tender.id }}>
                  <SubmitButton look="quiet" className="-ms-2">
                    {t("decline")}
                  </SubmitButton>
                </ActionForm>
              )
            )}
          </div>
        </Section>
      )}

      {offer && (offer.messages.length > 0 || result === "open") && (
        <Section title={t("messages")}>
          <Messages offerId={offer.id} messages={offer.messages} canWrite={result === "open"} />
        </Section>
      )}
    </Page>
  );
}
