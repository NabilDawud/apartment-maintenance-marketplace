import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ForgotPassword } from "@/components/auth/forgot-password";
import { AuthFrame } from "@/components/auth/frame";
import { redirect } from "@/i18n/navigation";
import { canSendMail } from "@/server/mail";
import { getViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("forgot"), robots: { index: false } };
}

export default async function ForgotPasswordPage() {
  if (await getViewer()) redirect({ href: "/account", locale: await getLocale() });
  if (!canSendMail()) notFound();
  return (
    <AuthFrame>
      <ForgotPassword />
    </AuthFrame>
  );
}
