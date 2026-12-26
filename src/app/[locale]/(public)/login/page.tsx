import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthFrame } from "@/components/auth/frame";
import { LoginForm } from "@/components/auth/login-form";
import { ButtonLink } from "@/components/ui/button";
import { safeReturnPath } from "@/domain/account";
import { Link, redirect } from "@/i18n/navigation";
import { canSendMail } from "@/server/mail";
import { getViewer } from "@/server/session";
import { searchable } from "@/server/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("logIn"), alternates: await searchable("/login") };
}

export default async function LoginPage({ searchParams }: PageProps<"/[locale]/login">) {
  const next = safeReturnPath((await searchParams).next);
  const [viewer, t] = await Promise.all([getViewer(), getTranslations("auth")]);
  if (viewer) redirect({ href: next ?? "/dashboard", locale: await getLocale() });
  return (
    <AuthFrame title={t("logInTitle")}>
      <LoginForm next={next ?? "/dashboard"} />
      {canSendMail() && (
        <p className="mt-3">
          <ButtonLink href="/forgot-password" look="quiet" className="-mx-2">
            {t("forgot")}
          </ButtonLink>
        </p>
      )}
      <p className="mt-8 border-t border-line pt-6">
        {t("noAccount")}{" "}
        <Link href={{ pathname: "/register", query: next ? { next } : {} }} className="font-semibold text-plate underline underline-offset-4">
          {t("register")}
        </Link>
      </p>
    </AuthFrame>
  );
}
