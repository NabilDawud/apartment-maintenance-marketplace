"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PASSWORD_LENGTH } from "@/domain/account";
import { ButtonLink } from "../ui/button";
import { PasswordField } from "../ui/fields";
import { AuthSubmit } from "./auth-submit";
import { authRequest } from "./request";
import { AuthStep } from "./step";
import { useAuthForm } from "./use-auth-form";
import { useFocusOnContent } from "./use-focus";

export function ResetPassword({ token }: { token: string }) {
  const t = useTranslations("auth");
  const [done, setDone] = useState(false);
  const { form, pending, error, general, problem } = useAuthForm(
    ["newPassword"],
    ({ newPassword }) => authRequest("/reset-password", { token, newPassword }),
    () => {
      setDone(true);
      return "stay";
    },
  );
  useFocusOnContent(done);

  if (done) {
    return (
      <AuthStep title={t("resetDone")} intro={t("resetDoneText")}>
        <ButtonLink href="/login">{t("logIn")}</ButtonLink>
      </AuthStep>
    );
  }
  return (
    <AuthStep title={t("resetTitle")} intro={t("resetText")}>
      <form {...form} className="grid gap-5">
        <PasswordField name="newPassword" autoComplete="new-password" label={t("newPassword")} hint={t("passwordHint", { min: PASSWORD_LENGTH.min })} error={error("newPassword")} />
        <AuthSubmit pending={pending} error={general}>
          {t("savePassword")}
        </AuthSubmit>
      </form>
      {/* The hour can pass while somebody thinks of a password. */}
      {problem?.code === "INVALID_TOKEN" && (
        <ButtonLink href="/forgot-password" look="secondary" className="mt-3 w-full">
          {t("newLink")}
        </ButtonLink>
      )}
    </AuthStep>
  );
}
