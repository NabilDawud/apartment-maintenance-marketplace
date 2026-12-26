"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { isolate } from "@/i18n/names";
import { ButtonLink } from "../ui/button";
import { AuthSubmit } from "./auth-submit";
import { authRequest } from "./request";
import { AuthStep } from "./step";
import { useAuthForm } from "./use-auth-form";
import { useFocusOnContent } from "./use-focus";

/** Only the press confirms the address. Some mail programs open every link first. */
export function ConfirmEmail({ token, email }: { token: string; email: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [done, setDone] = useState(false);
  const { form, pending, general } = useAuthForm(
    [],
    () => authRequest("/confirm-email", { token, locale }),
    () => {
      setDone(true);
      return "stay";
    },
  );
  useFocusOnContent(done);

  const address = { email: isolate(email) };
  if (done) {
    return (
      <AuthStep title={t("confirmDone")} intro={<p className="wrap-anywhere">{t("confirmDoneText", address)}</p>}>
        <ButtonLink href="/account">{t("toAccount")}</ButtonLink>
      </AuthStep>
    );
  }
  return (
    <AuthStep title={t("confirmTitle")} intro={<p className="wrap-anywhere">{t("confirmText", address)}</p>}>
      <form {...form} className="grid gap-5">
        <AuthSubmit pending={pending} error={general}>
          {t("confirm")}
        </AuthSubmit>
      </form>
    </AuthStep>
  );
}
