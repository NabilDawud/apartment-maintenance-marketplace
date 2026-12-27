import { cache } from "react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AskForm } from "@/components/requests/ask-form";
import { GiveBackJob, ReplaceWorker } from "@/components/requests/end-job";
import { RequestFacts } from "@/components/requests/facts";
import { Feed } from "@/components/requests/feed";
import { NextStep } from "@/components/requests/next-step";
import { Offers, type Everyone } from "@/components/requests/offers";
import { AddPhotos, Photos } from "@/components/requests/photos";
import { RatingForm } from "@/components/requests/rating-form";
import { StageStrip } from "@/components/requests/stage-strip";
import type { Candidate } from "@/components/requests/worker-choices";
import { Page, Panel } from "@/components/shell/page";
import { ActionDialog } from "@/components/ui/dialog";
import { TextArea } from "@/components/ui/fields";
import { PlacePlate, Urgent } from "@/components/ui/marks";
import { upcomingDays } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { MAX_PHOTOS } from "@/domain/photos";
import { isOpen } from "@/domain/request-flow";
import { nameIn, namesIn } from "@/i18n/names";
import { redirect } from "@/i18n/navigation";
import { cancelRequest, rejectRequest } from "@/server/actions/requests";
import { pastJob, requestDetails, type RequestDetails } from "@/server/queries/requests";
import { workersOfTrade, type TradeWorker } from "@/server/queries/workers";
import { photoStoreState } from "@/server/services/photos";
import { requireViewer } from "@/server/session";

const load = cache(async (id: string) => {
  const viewer = await requireViewer();
  const request = await requestDetails(viewer, id);
  if (!request) {
    // A worker who had this job reads on the page of their offer how it ended.
    const tenderId = await pastJob(viewer, id);
    return tenderId ? redirect({ href: `/tenders/${tenderId}`, locale: await getLocale() }) : notFound();
  }
  return { viewer, request };
});

export async function generateMetadata({ params }: PageProps<"/[locale]/requests/[id]">): Promise<Metadata> {
  return { title: (await load((await params).id)).request.title };
}

export default async function RequestPage({ params }: PageProps<"/[locale]/requests/[id]">) {
  const { viewer, request } = await load((await params).id);
  const [t, report, list, tender, ofWorkers, locale] = await Promise.all([getTranslations("request"), getTranslations("report"), getTranslations("requests"), getTranslations("tender"), getTranslations("workers"), getLocale()]);
  const { round, can } = request;
  const { region } = request.building;
  const isNear = (worker: TradeWorker) => !region || worker.areas.some(({ id }) => id === region.id);
  // A round for everyone has nobody to choose.
  const found = can.findWorker || (round && !round.isPublic) ? await workersOfTrade(viewer, request.category.id) : [];
  const workers = [...found.filter(isNear), ...found.filter((worker) => !isNear(worker))];
  const asCandidate = (worker: TradeWorker): Candidate => ({
    id: worker.id,
    name: worker.name,
    rating: worker.rating === null ? null : ofWorkers("rating", { rating: worker.rating.toFixed(1), count: worker.ratings }),
    place: `${namesIn(locale, worker.areas)}${isNear(worker) ? "" : ` (${tender("far")})`}`,
  });
  const everyone = {
    region: region && nameIn(locale, region),
    hint: region ? (found.some(isNear) ? null : tender("nobodyNear")) : request.building.ownerId === viewer.id ? tender("noRegion") : null,
  };
  const invited = new Set(round?.invited.map((worker) => worker.id));
  const canAdd = can.changePhotos && request.photos.length < MAX_PHOTOS && (await photoStoreState()) === "open";
  const ended = request.status === "CANCELLED" || request.status === "REJECTED";

  return (
    <Page
      back={{ href: "/requests", label: list(viewer.role === "WORKER" ? "jobs" : "title") }}
      title={
        <span className="flex flex-wrap items-start gap-4">
          <PlacePlate unit={request.unit} />
          <span dir="auto" className="min-w-0 flex-1 basis-28">
            {request.title}
          </span>
        </span>
      }
      intro={request.urgency === "URGENT" && isOpen(request.status) && <Urgent />}
    >
      {!ended && <StageStrip request={request} />}
      {/* On phones: the next step, then where and who, then the rest. */}
      <div className="mt-8 grid gap-x-12 gap-y-12 lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:grid-rows-[auto_1fr]">
        <div className="grid min-w-0 content-start gap-5">
          <NextStep request={request} viewer={viewer}>
            {can.findWorker && request.forWorkers && <Ask requestId={request.id} texts={request.forWorkers} photos={request.photos} workers={workers.map(asCandidate)} everyone={everyone} category={nameIn(locale, request.category)} />}
          </NextStep>
          {can.rate && <Rate requestId={request.id} />}
          {round && (
            <div className="mt-7">
              <Offers round={round} hasTenant={request.tenant !== "none"} moreWorkers={workers.filter((worker) => !invited.has(worker.id)).map(asCandidate)} everyone={everyone} />
            </div>
          )}
        </div>
        <aside className="grid content-start gap-10 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Side request={request} viewer={viewer} />
        </aside>
        <div className="grid min-w-0 content-start gap-12">
          <section>
            <h2 className="text-section">{t("problem")}</h2>
            <p dir="auto" className="mt-2 max-w-prose whitespace-pre-line wrap-anywhere">
              {request.description}
            </p>
            <Photos photos={request.photos} remove={can.changePhotos ? "reporter" : can.moderate ? "administrator" : null} marksHidden={round !== null} />
            {canAdd && <AddPhotos requestId={request.id} present={request.photos.length} hint={report(viewer.role === "OWNER" ? "photosHintOwner" : "photosHint", { max: MAX_PHOTOS })} />}
          </section>
          <section>
            <h2 className="mb-5 text-section">{t("history")}</h2>
            <Feed request={request} />
          </section>
        </div>
      </div>
    </Page>
  );
}

async function Ask({ requestId, texts, photos, workers, everyone, category }: { requestId: string; texts: NonNullable<RequestDetails["forWorkers"]>; photos: RequestDetails["photos"]; workers: Candidate[]; everyone: Everyone; category: string }) {
  const [t, ofWorkers, ui] = await Promise.all([getTranslations("tender"), getTranslations("workers"), getTranslations("ui")]);
  return (
    <AskForm
      requestId={requestId}
      {...texts}
      photos={photos.map(({ id, width, height, forWorkers }, index) => ({ id, width, height, forWorkers, name: ui("photo", { number: index + 1 }) }))}
      days={upcomingDays()}
      workers={workers}
      labels={{
        who: t("who"),
        invited: t("invited"),
        public: everyone.region ? t("publicNear", { area: everyone.region }) : t("public"),
        publicHint: everyone.hint,
        workers: t("workers", { category }),
        noWorkers: t("noWorkers", { category }),
        noRating: ofWorkers("noRating"),
        name: t("name"),
        nameHint: t("nameHint"),
        brief: t("brief"),
        briefHint: t("briefHint"),
        photos: t("photos"),
        photosHint: t("photosHint"),
        deadline: t("deadline"),
        ask: t("ask"),
      }}
    />
  );
}

async function Rate({ requestId }: { requestId: string }) {
  const t = await getTranslations("request");
  return (
    <Panel>
      <h2 className="text-section">{t("rate")}</h2>
      <p className="mt-1 text-muted">{t("rateText")}</p>
      <RatingForm requestId={requestId} labels={{ rating: t("rating"), comment: t("rateComment"), action: t("rateAction"), stars: [1, 2, 3, 4, 5].map((count) => t("stars", { count })) }} />
    </Panel>
  );
}

async function Side({ request, viewer }: Awaited<ReturnType<typeof load>>) {
  const t = await getTranslations("request");
  const { can } = request;
  // When the worker is late or gone, the next step offers this already.
  const canReplace = can.takeBack && request.step !== "lateStart" && request.step !== "workerGone";
  const mine = viewer.role === "TENANT" ? request.work?.ratings.tenant : viewer.role === "OWNER" ? request.work?.ratings.owner : null;
  return (
    <>
      <RequestFacts request={request} viewer={viewer} />
      {mine && (
        <section>
          <h2 className="text-section">{t("rated")}</h2>
          <p className="mt-2 font-medium">{t("stars", { count: mine.rating })}</p>
          {mine.comment && (
            <p dir="auto" className="whitespace-pre-line wrap-anywhere">
              {mine.comment}
            </p>
          )}
          {mine.isHidden && <p className="mt-1 text-muted">{t("ratingHidden")}</p>}
        </section>
      )}
      {(can.reject || can.cancel || canReplace || can.giveBack) && (
        <section>
          <h2 className="text-section">{t("more")}</h2>
          <div className="mt-2 grid justify-items-start gap-1">
            {canReplace && <ReplaceWorker request={request} look="quiet" className="-ms-2" />}
            {can.giveBack && <GiveBackJob request={request} look="quiet" className="-ms-2" />}
            {can.reject && (
              <ActionDialog className="-ms-2" label={t("reject")} look="quietDanger" title={t("rejectTitle")} text={t("rejectText")} action={rejectRequest} fields={{ requestId: request.id }} submit={t("reject")} submitLook="danger">
                <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
              </ActionDialog>
            )}
            {can.cancel && (
              <ActionDialog
                className="-ms-2"
                label={t("cancel")}
                look="quietDanger"
                title={t("cancelTitle")}
                text={t(viewer.role === "TENANT" ? "cancelTextTENANT" : request.tenant === "none" ? "cancelTextNoTenant" : "cancelTextOWNER")}
                action={cancelRequest}
                fields={{ requestId: request.id }}
                submit={t("cancel")}
                submitLook="danger"
              >
                <TextArea name="reason" label={t("reason")} optional={viewer.role === "TENANT"} rows={3} maxLength={limits.reason} />
              </ActionDialog>
            )}
          </div>
        </section>
      )}
    </>
  );
}
