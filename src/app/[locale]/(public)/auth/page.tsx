import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

/** The address of the login page in earlier versions. */
export default async function OldLoginPage({ searchParams }: PageProps<"/[locale]/auth">) {
  redirect({ href: (await searchParams).mode === "register" ? "/register" : "/login", locale: await getLocale() });
}
