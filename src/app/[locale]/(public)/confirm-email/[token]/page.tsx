import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ConfirmEmail } from "@/components/auth/confirm-email";
import { AuthFrame } from "@/components/auth/frame";
import { ButtonLink } from "@/components/ui/button";
import { canSendMail } from "@/server/mail";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("confirmTitle"), robots: { index: false } };
}

/** What the link in the mail opens. */
export default async function ConfirmEmailPage({ params }: PageProps<"/[locale]/confirm-email/[token]">) {
  if (!canSendMail()) notFound();
  const { token } = await params;
  const { addressOf } = await import("@/server/email-links");
  const email = await addressOf(token);
  if (email) {
    return (
      <AuthFrame>
        <ConfirmEmail token={token} email={email} />
      </AuthFrame>
    );
  }

  const t = await getTranslations("auth");
  return (
    <AuthFrame title={t("deadLink")} intro={t("deadConfirmText")} lit={0}>
      <ButtonLink href="/account">{t("toAccount")}</ButtonLink>
    </AuthFrame>
  );
}
