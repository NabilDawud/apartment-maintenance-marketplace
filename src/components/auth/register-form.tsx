"use client";

import { useLocale, useTranslations } from "next-intl";
import { MAX_NAME, PASSWORD_LENGTH } from "@/domain/account";
import { getPathname, Link } from "@/i18n/navigation";
import { ChoiceField, PasswordField, TextField } from "../ui/fields";
import { AuthSubmit } from "./auth-submit";
import { authRequest } from "./request";
import { useAuthForm } from "./use-auth-form";

const roles = ["TENANT", "OWNER", "WORKER"] as const;

export function RegisterForm({ role, next, loginHref }: { role?: string; next: string; loginHref: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const { form, pending, error, general, problem } = useAuthForm(
    ["role", "name", "email", "password"],
    ({ role, name, email, password }) => authRequest("/sign-up/email", { role, name: name.trim(), email: email.trim(), password, locale }),
    () => window.location.assign(getPathname({ href: next, locale })),
  );
  return (
    <form {...form} className="grid gap-5">
      <ChoiceField name="role" legend={t("role")} columns="" defaultValue={role} error={error("role")} choices={roles.map((value) => ({ value, label: t(value), hint: t(`${value}Text`) }))} />
      <TextField name="name" autoComplete="name" maxLength={MAX_NAME} label={t("name")} hint={t("nameHint")} error={error("name")} />
      <div className="grid gap-1">
        <TextField name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" className="rtl:[&_input]:text-end" label={t("email")} error={error("email")} />
        {problem?.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" && (
          <Link href={loginHref} className="justify-self-start font-semibold text-plate underline underline-offset-4">
            {t("logIn")}
          </Link>
        )}
      </div>
      <PasswordField name="password" autoComplete="new-password" label={t("password")} hint={t("passwordHint", { min: PASSWORD_LENGTH.min })} error={error("password")} />
      <AuthSubmit pending={pending} error={general}>
        {t("register")}
      </AuthSubmit>
    </form>
  );
}
