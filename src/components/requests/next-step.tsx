import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatDate } from "@/domain/dates";
import { limits } from "@/domain/limits";
import { ANSWER_DAYS, isOpen } from "@/domain/request-flow";
import { isolate } from "@/i18n/names";
import type { Viewer } from "@/server/access";
import { closeRequest, confirmWork, finishWork, sendBackWork, startWork } from "@/server/actions/requests";
import type { RequestDetails } from "@/server/queries/requests";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ActionDialog } from "../ui/dialog";
import { TextArea } from "../ui/fields";
import { Light } from "../ui/marks";
import { ReplaceWorker } from "./end-job";
import { RequestLinks } from "./request-links";
import { useStepText } from "./rows";

/** What happens next, and the button for it when it is this person's turn. */
export function NextStep({ request, viewer, children }: { request: RequestDetails; viewer: Viewer; children?: ReactNode }) {
  const t = useTranslations();
  const locale = useLocale();
  const stepText = useStepText();
  const open = isOpen(request.status);
  const ended = request.feed.findLast((item) => item.kind === "event" && (item.action === "REQUEST_CANCELLED" || item.action === "REQUEST_REJECTED"));
  const key = `explain.${viewer.role}.${request.step}` as "explain.OWNER.confirmWork";
  // This step is explained by what the tenant does next.
  const isExplained = open && t.has(key) && !(request.movedOutAt && request.step === "finishWork");
  const finishedOn = request.times.confirming ? formatDate(request.times.confirming, locale) : "";
  return (
    <section className={`rounded-control border p-5 sm:p-7 ${request.mine ? "border-lamp bg-lamp-wash" : "border-line bg-white"}`}>
      <div className="flex items-start gap-4">
        <Light state={request.mine ? "lit" : open ? "busy" : "dark"} className="mt-2 origin-top scale-125" />
        <div className="min-w-0 flex-1">
          <h2 className="text-section">{stepText(request)}</h2>
          {request.movedOutAt && <MovedOut request={request} viewer={viewer} movedOutAt={request.movedOutAt} />}
          {isExplained && <p className="mt-1.5 max-w-prose">{t(key, { days: ANSWER_DAYS, date: finishedOn, worker: isolate(request.workerName ?? "") } as never)}</p>}
          {request.work?.isDayPassed && request.can.comment && request.step !== "lateStart" && request.step !== "workerGone" && <p className="mt-1.5 max-w-prose font-medium">{t("request.dayPassed")}</p>}
          {request.work?.isSuspended && <p className="mt-1.5 max-w-prose font-medium">{t("request.workerSuspended", { worker: isolate(request.work.workerName) })}</p>}
          {ended?.kind === "event" && ended.reason && (
            <p dir="auto" className="mt-1.5 max-w-prose whitespace-pre-line">
              {ended.reason}
            </p>
          )}
          <Actions request={request} />
        </div>
      </div>
      {request.alsoOpen.length > 0 && (
        <div className="mt-6 rounded-control bg-white p-5 sm:p-6">
          <p className="font-medium">{t("request.alsoOpen", { count: request.alsoOpen.length })}</p>
          <RequestLinks requests={request.alsoOpen} />
          <p className="mt-3">{t("request.alsoOpenText")}</p>
        </div>
      )}
      {children && <div className="mt-6 rounded-control bg-white p-5 sm:p-6">{children}</div>}
    </section>
  );
}

/** Says that the tenant is gone, and what that changes for this person. */
function MovedOut({ request, viewer, movedOutAt }: { request: RequestDetails; viewer: Viewer; movedOutAt: Date }) {
  const t = useTranslations("request");
  const date = formatDate(movedOutAt, useLocale());
  const { can, step } = request;
  const willCheck = viewer.role === "OWNER" && step !== "tenantGone" && step !== "closeRequest";
  return (
    <p className="mt-1.5 max-w-prose font-medium">
      {viewer.role === "TENANT" ? t("movedOutTENANT", { date }) : t("movedOut", { tenant: isolate(request.tenantName), date })}
      {willCheck && ` ${t("movedOutOWNER")}`}
      {(can.start || can.finish) && ` ${t("movedOutWORKER")}`}
    </p>
  );
}

function Actions({ request }: { request: RequestDetails }) {
  const t = useTranslations("request");
  const { id: requestId, can, step } = request;
  if ((step === "lateStart" || step === "workerGone") && can.takeBack) return <ReplaceWorker request={request} look={step === "workerGone" ? "primary" : undefined} className="mt-5" />;
  if (can.start) {
    return (
      <ActionForm action={startWork} fields={{ requestId }} className="mt-5">
        <SubmitButton>{t("start")}</SubmitButton>
      </ActionForm>
    );
  }
  if (can.finish) {
    return (
      <ActionDialog className="mt-5" label={t("finish")} look="primary" title={t(request.movedOutAt ? "finishTitleOwner" : "finishTitle")} text={t(request.movedOutAt ? "finishTextOwner" : "finishText")} action={finishWork} fields={{ requestId }} submit={t("finish")}>
        <TextArea name="notes" label={t("finishNotes")} hint={t("finishNotesHint")} optional rows={3} maxLength={limits.notes} />
      </ActionDialog>
    );
  }
  if (can.confirm) {
    return (
      <div className="mt-5 flex flex-wrap items-start gap-3">
        <ActionForm action={confirmWork} fields={{ requestId }}>
          <SubmitButton>{t("confirm")}</SubmitButton>
        </ActionForm>
        <ActionDialog label={t("sendBack")} title={t("sendBackTitle")} text={t("sendBackText")} action={sendBackWork} fields={{ requestId }} submit={t("sendBackAction")}>
          <TextArea name="reason" label={t("sendBackReason")} rows={3} maxLength={limits.reason} />
        </ActionDialog>
      </div>
    );
  }
  if (can.close) {
    return (
      <ActionForm action={closeRequest} fields={{ requestId }} className="mt-5">
        <SubmitButton>{t("close")}</SubmitButton>
      </ActionForm>
    );
  }
  return null;
}
