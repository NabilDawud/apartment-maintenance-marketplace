import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthFrame } from "@/components/auth/frame";
import { RegisterForm } from "@/components/auth/register-form";
import { loginPath, safeReturnPath } from "@/domain/account";
import { Link, redirect } from "@/i18n/navigation";
import { getViewer } from "@/server/session";
import { searchable } from "@/server/site";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("register"), alternates: await searchable("/register") };
}

export default async function RegisterPage({ searchParams }: PageProps<"/[locale]/register">) {
  const query = await searchParams;
  const next = safeReturnPath(query.next);
  const [viewer, t] = await Promise.all([getViewer(), getTranslations("auth")]);
  if (viewer) redirect({ href: next ?? "/dashboard", locale: await getLocale() });
  // Someone who follows a join link rents the unit, unless they say otherwise.
  const role = typeof query.role === "string" ? query.role.toUpperCase() : next?.startsWith("/join/") ? "TENANT" : undefined;
  const loginHref = loginPath(next);
  return (
    <AuthFrame title={t("registerTitle")}>
      <RegisterForm role={role} next={next ?? "/dashboard"} loginHref={loginHref} />
      <p className="mt-8 border-t border-line pt-6">
        {t("hasAccount")}{" "}
        <Link href={loginHref} className="font-semibold text-plate underline underline-offset-4">
          {t("logIn")}
        </Link>
      </p>
    </AuthFrame>
  );
}
