import { cache } from "react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ConfirmEmail } from "@/components/auth/confirm-email";
import { AuthFrame } from "@/components/auth/frame";
import { ButtonLink } from "@/components/ui/button";
import { canSendMail } from "@/server/mail";

const load = cache(async (token: string) => {
  if (!canSendMail()) notFound();
  const { addressOf } = await import("@/server/email-links");
  return addressOf(token);
});

export async function generateMetadata({ params }: PageProps<"/[locale]/confirm-email/[token]">): Promise<Metadata> {
  const email = await load((await params).token);
  return { title: (await getTranslations("auth"))(email ? "confirmTitle" : "deadLink"), robots: { index: false } };
}

/** What the link in the mail opens. */
export default async function ConfirmEmailPage({ params }: PageProps<"/[locale]/confirm-email/[token]">) {
  const { token } = await params;
  const email = await load(token);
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
