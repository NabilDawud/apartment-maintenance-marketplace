"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { isolate } from "@/i18n/names";
import { Button, ButtonLink } from "../ui/button";
import { TextField } from "../ui/fields";
import { AuthSubmit } from "./auth-submit";
import { authRequest } from "./request";
import { AuthStep } from "./step";
import { useAuthForm } from "./use-auth-form";
import { useFocusOnContent } from "./use-focus";

/** Asks for a link by mail. The answer never says whether the address has an account. */
export function ForgotPassword() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { form, pending, error, general } = useAuthForm(
    ["email"],
    ({ email }) => authRequest("/request-password-reset", { email: email.trim(), redirectTo: `/${locale}/reset-password` }),
    (element) => {
      setSentTo(String(new FormData(element).get("email")).trim());
      return "stay";
    },
  );
  useFocusOnContent(sentTo);

  if (sentTo) {
    return (
      <AuthStep title={t("sent")} intro={<p className="[overflow-wrap:anywhere]">{t("sentText", { email: isolate(sentTo) })}</p>}>
        <p>{t("sentHelp")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/login">{t("backToLogin")}</ButtonLink>
          <Button look="secondary" onClick={() => setSentTo(null)}>
            {t("otherAddress")}
          </Button>
        </div>
      </AuthStep>
    );
  }
  return (
    <AuthStep title={t("forgot")} intro={t("forgotText")}>
      <form {...form} className="grid gap-5">
        <TextField name="email" type="email" autoComplete="username" inputMode="email" dir="ltr" className="rtl:[&_input]:text-end" label={t("email")} error={error("email")} />
        <AuthSubmit pending={pending} error={general}>
          {t("sendLink")}
        </AuthSubmit>
      </form>
      <p className="mt-6">
        <ButtonLink href="/login" look="quiet" className="-mx-2">
          {t("backToLogin")}
        </ButtonLink>
      </p>
    </AuthStep>
  );
}
