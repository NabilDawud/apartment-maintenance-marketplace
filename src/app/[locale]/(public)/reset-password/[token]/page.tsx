import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { AuthFrame } from "@/components/auth/frame";
import { ResetPassword } from "@/components/auth/reset-password";
import { ButtonLink } from "@/components/ui/button";
import { canSendMail } from "@/server/mail";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("resetTitle"), robots: { index: false } };
}

/** What the link in the mail opens. Opening it does not use it up, because some mail programs open every link first. */
export default async function ResetPasswordPage({ params }: PageProps<"/[locale]/reset-password/[token]">) {
  if (!canSendMail()) notFound();
  const { token } = await params;
  const { resetLinkWorks } = await import("@/server/auth");
  if (await resetLinkWorks(token)) {
    return (
      <AuthFrame>
        <ResetPassword token={token} />
      </AuthFrame>
    );
  }

  const t = await getTranslations("auth");
  return (
    <AuthFrame title={t("deadLink")} intro={t("deadLinkText")} lit={0}>
      <ButtonLink href="/forgot-password">{t("newLink")}</ButtonLink>
    </AuthFrame>
  );
}
