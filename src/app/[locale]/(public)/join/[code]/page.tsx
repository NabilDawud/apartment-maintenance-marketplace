import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AuthFrame } from "@/components/auth/frame";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { ButtonLink } from "@/components/ui/button";
import { normalizeCode } from "@/domain/codes";
import { DomainError } from "@/domain/errors";
import { askToJoin } from "@/server/actions/properties";
import { findUnitByCode } from "@/server/services/memberships";
import { getViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  // Links to a unit are for the people who receive them, not for search engines.
  return { title: (await getTranslations("home"))("tenantStart"), robots: { index: false } };
}

/** What a tenant opens when the owner shares a unit's link. */
export default async function JoinPage({ params }: PageProps<"/[locale]/join/[code]">) {
  const code = normalizeCode(decodeURIComponent((await params).code));
  const [viewer, t, auth, unit] = await Promise.all([
    getViewer(),
    getTranslations("join"),
    getTranslations("auth"),
    findUnitByCode(code).catch((error: unknown) => {
      if (error instanceof DomainError) return null;
      throw error;
    }),
  ]);

  if (!unit) {
    return (
      <AuthFrame title={t("invalid")} intro={t("invalidText")} lit={0}>
        <ButtonLink href={viewer ? "/dashboard" : "/"}>{t("home")}</ButtonLink>
      </AuthFrame>
    );
  }

  const title = t("title", { unit: unit.label, building: unit.building.name });
  if (!viewer) {
    const next = `/join/${code}`;
    return (
      <AuthFrame title={title} intro={t("textGuest")} lit={1}>
        <div className="flex flex-wrap gap-3">
          <ButtonLink href={{ pathname: "/register", query: { next } }}>{auth("register")}</ButtonLink>
          <ButtonLink href={{ pathname: "/login", query: { next } }} look="secondary">
            {auth("logIn")}
          </ButtonLink>
        </div>
      </AuthFrame>
    );
  }

  const canJoin = viewer.role === "TENANT" || viewer.role === "OWNER";
  const properties = await getTranslations("properties");
  return (
    <AuthFrame title={title} intro={t(`text${viewer.role}`)} lit={1}>
      {canJoin ? (
        <ActionForm action={askToJoin} fields={{ code }}>
          <SubmitButton>{properties("ask")}</SubmitButton>
        </ActionForm>
      ) : (
        <ButtonLink href="/dashboard">{t("home")}</ButtonLink>
      )}
    </AuthFrame>
  );
}
