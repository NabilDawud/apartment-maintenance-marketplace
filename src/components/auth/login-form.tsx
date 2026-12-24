"use client";

import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/i18n/navigation";
import { PasswordField, TextField } from "../ui/fields";
import { AuthSubmit } from "./auth-submit";
import { authRequest } from "./request";
import { useAuthForm } from "./use-auth-form";

export function LoginForm({ next }: { next: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { form, pending, error, general } = useAuthForm(
    ["email", "password"],
    ({ email, password }) => authRequest("/sign-in/email", { email: email.trim(), password }),
    () => window.location.assign(getPathname({ href: next, locale })),
  );
  return (
    <form {...form} className="grid gap-5">
      <TextField name="email" type="email" autoComplete="username" inputMode="email" dir="ltr" className="rtl:[&_input]:text-end" label={t("email")} error={error("email")} />
      <PasswordField name="password" autoComplete="current-password" label={t("password")} error={error("password")} />
      <AuthSubmit pending={pending} error={general}>
        {t("logIn")}
      </AuthSubmit>
    </form>
  );
}
