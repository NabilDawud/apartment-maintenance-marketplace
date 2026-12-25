import { useTranslations } from "next-intl";
import { limits } from "@/domain/limits";
import { isolate } from "@/i18n/names";
import { giveBackJob, takeBackJob } from "@/server/actions/requests";
import type { RequestDetails } from "@/server/queries/requests";
import type { Look } from "../ui/button";
import { ActionDialog } from "../ui/dialog";
import { TextArea } from "../ui/fields";

type Props = { request: Pick<RequestDetails, "id" | "workerName" | "tenant">; look?: Look; className?: string };

/** For the owner: takes the job back, so that someone else can do it. */
export function ReplaceWorker({ request, look, className }: Props) {
  const t = useTranslations("request");
  const title = t("takeBackTitle", { worker: isolate(request.workerName ?? "") });
  return (
    <ActionDialog className={className} label={t("takeBack")} look={look} title={title} text={t(request.tenant === "none" ? "takeBackTextNoTenant" : "takeBackText")} action={takeBackJob} fields={{ requestId: request.id }} submit={t("takeBack")}>
      <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
    </ActionDialog>
  );
}

/** For the worker: they can't come, or can't finish. */
export function GiveBackJob({ request, look, className }: Props) {
  const t = useTranslations("request");
  return (
    <ActionDialog className={className} label={t("giveBack")} look={look} title={t("giveBackTitle")} text={t(request.tenant === "none" ? "giveBackTextNoTenant" : "giveBackText")} action={giveBackJob} fields={{ requestId: request.id }} submit={t("giveBack")}>
      <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
    </ActionDialog>
  );
}
