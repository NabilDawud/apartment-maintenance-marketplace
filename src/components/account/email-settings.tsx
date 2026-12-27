"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { MAX_EMAIL } from "@/domain/account";
import { isolate } from "@/i18n/names";
import { AuthSubmit } from "../auth/auth-submit";
import { authRequest } from "../auth/request";
import { useAuthForm } from "../auth/use-auth-form";
import { Dialog } from "../ui/dialog";
import { PasswordField, TextField } from "../ui/fields";
import { useToast } from "../ui/toast";

/** What happens after a link was sent: the page then says where it went. */
function useLinkSent() {
  const success = useTranslations("success");
  const toast = useToast();
  const router = useRouter();
  return () => {
    toast(success("linkSent"));
    router.refresh();
    return "stay" as const;
  };
}

/** The address of the account: whether it is confirmed, a link that confirms it, and the way to another one. */
export function EmailSettings({ email, isConfirmed, sentTo }: { email: string; isConfirmed: boolean; /** Where a link is on its way to. */ sentTo: string | null }) {
  const t = useTranslations("account");
  const Icon = isConfirmed ? CircleCheck : TriangleAlert;
  return (
    <div className="grid gap-5">
      <div>
        <p className="font-medium wrap-anywhere">
          <bdi>{email}</bdi>
        </p>
        <p className={`flex items-center gap-2 ${isConfirmed ? "text-good" : "text-lamp-ink"}`}>
          <Icon aria-hidden className="size-5 shrink-0" />
          {t(isConfirmed ? "confirmed" : "notConfirmed")}
        </p>
        <p className="mt-2 text-muted">{t("emailWhy")}</p>
      </div>
      {sentTo && (
        <div role="status" className="rounded-control bg-plate-wash px-4 py-3">
          <p className="wrap-anywhere">{t("sentTo", { email: isolate(sentTo) })}</p>
          <p className="text-sm text-muted">{t("sentHelp")}</p>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-3">
        {!isConfirmed && <ConfirmForm isAgain={sentTo === email} />}
        <Dialog label={t("changeEmail")} title={t("changeEmail")}>
          <ChangeForm />
        </Dialog>
      </div>
    </div>
  );
}

function ConfirmForm({ isAgain }: { isAgain: boolean }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const { form, pending, general } = useAuthForm([], () => authRequest("/send-email-link", { locale }), useLinkSent());
  return (
    <form {...form} className="grid gap-3">
      <AuthSubmit pending={pending} error={general} className="justify-self-start">
        {t(isAgain ? "sendAgain" : "sendLink")}
      </AuthSubmit>
    </form>
  );
}

function ChangeForm() {
  const t = useTranslations("account");
  const locale = useLocale();
  const sent = useLinkSent();
  const { form, pending, error, general } = useAuthForm(
    ["email", "currentPassword"],
    ({ email, currentPassword }) => authRequest("/send-new-email-link", { email: email.trim(), currentPassword, locale }),
    (element) => {
      element.reset();
      element.closest("dialog")?.close();
      return sent();
    },
  );
  return (
    <form {...form} className="grid gap-5">
      <p className="text-muted">{t("changeEmailText")}</p>
      <TextField name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" className="rtl:[&_input]:text-end" maxLength={MAX_EMAIL} label={t("newEmail")} error={error("email")} />
      <PasswordField name="currentPassword" autoComplete="current-password" label={t("currentPassword")} error={error("currentPassword")} />
      <AuthSubmit pending={pending} error={general} className="justify-self-start">
        {t("sendToNew")}
      </AuthSubmit>
    </form>
  );
}
