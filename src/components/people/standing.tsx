import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ANSWER_DAYS } from "@/domain/request-flow";
import { limits } from "@/domain/limits";
import { isolate } from "@/i18n/names";
import { reinstateWorker, suspendWorker, switchOff, switchOn } from "@/server/actions/people";
import type { PersonDetails } from "@/server/queries/people";
import { Panel } from "../shell/page";
import { ActionForm, SubmitButton } from "../ui/action-form";
import { ActionDialog } from "../ui/dialog";
import { TextArea } from "../ui/fields";

function State({ title, text, reason, stopped, children }: { title: string; text?: string; reason?: string | null; stopped?: boolean; children: ReactNode }) {
  const t = useTranslations("notifications");
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 py-6 first:pt-0 last:pb-0">
      <div className="min-w-0 max-w-prose flex-1 basis-64">
        <h2 className={`text-item font-bold ${stopped ? "text-bad" : ""}`}>{title}</h2>
        {text && <p className="mt-1 text-muted">{text}</p>}
        {reason && <p className="mt-2 whitespace-pre-line wrap-anywhere">{t("reason", { reason: isolate(reason) })}</p>}
      </div>
      {children}
    </div>
  );
}

/** Whether this person can log in and take work, with the buttons that change it. */
export function Standing({ person }: { person: PersonDetails }) {
  const t = useTranslations("people");
  const profile = useTranslations("profile");
  const { can, worker, role } = person;
  const fields = { personId: person.id };
  const name = isolate(person.name);
  const isSuspended = worker?.status === "SUSPENDED";
  const whyOff = person.isActive ? null : person.decisions.find(({ action }) => action === "ACCOUNT_SWITCHED_OFF")?.reason;
  return (
    <Panel className="divide-y divide-line">
      {worker && (
        <State title={t("work", { status: profile(worker.status) })} text={isSuspended ? t("suspendedText") : undefined} reason={isSuspended ? worker.reason : null} stopped={isSuspended}>
          {can.suspend && (
            <ActionDialog label={t("suspend")} title={t("suspendTitle", { name })} text={t("suspendText")} action={suspendWorker} fields={fields} submit={t("suspend")} submitLook="danger">
              <TextArea name="reason" label={t("reason")} rows={3} maxLength={limits.reason} />
            </ActionDialog>
          )}
          {can.reinstate && (
            <ActionForm action={reinstateWorker} fields={fields}>
              <SubmitButton look="secondary">{t("reinstate")}</SubmitButton>
            </ActionForm>
          )}
        </State>
      )}
      <State title={t(person.isActive ? "on" : "off")} text={t(person.isActive ? "onText" : "offText")} reason={whyOff} stopped={!person.isActive}>
        {can.switchOff && role !== "SUPER_ADMIN" && (
          <ActionDialog label={t("switchOff")} title={t("switchOffTitle", { name })} text={t(`switchOffText.${role}`, { days: ANSWER_DAYS })} action={switchOff} fields={fields} submit={t("switchOff")} submitLook="danger">
            <TextArea name="reason" label={t("reason")} hint={t("reasonPrivate")} rows={3} maxLength={limits.reason} />
          </ActionDialog>
        )}
        {can.switchOn && (
          <ActionForm action={switchOn} fields={fields}>
            <SubmitButton look="secondary">{t("switchOn")}</SubmitButton>
          </ActionForm>
        )}
      </State>
    </Panel>
  );
}
