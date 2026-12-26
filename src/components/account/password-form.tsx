"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { PASSWORD_LENGTH } from "@/domain/account";
import { authRequest } from "../auth/request";
import { useAuthForm } from "../auth/use-auth-form";
import { AuthSubmit } from "../auth/auth-submit";
import { PasswordField } from "../ui/fields";
import { useToast } from "../ui/toast";

/** Changing the password logs the other devices out. */
export function PasswordForm() {
  const t = useTranslations("account");
  const success = useTranslations("success");
  const toast = useToast();
  const router = useRouter();
  const { form, pending, error, general } = useAuthForm(
    ["currentPassword", "newPassword"],
    (passwords) => authRequest("/change-password", { ...passwords, revokeOtherSessions: true }),
    (element) => {
      element.reset();
      toast(success("passwordChanged"));
      // A new password also gives this browser a new login. The pages have to know it, see `keepDevice`.
      router.refresh();
      return "stay";
    },
  );
  return (
    <form {...form} className="grid gap-5">
      <PasswordField name="currentPassword" autoComplete="current-password" label={t("currentPassword")} error={error("currentPassword")} />
      <PasswordField name="newPassword" autoComplete="new-password" label={t("newPassword")} hint={t("passwordHint", { min: PASSWORD_LENGTH.min })} error={error("newPassword")} />
      <AuthSubmit pending={pending} error={general} className="justify-self-start">
        {t("changePassword")}
      </AuthSubmit>
    </form>
  );
}
