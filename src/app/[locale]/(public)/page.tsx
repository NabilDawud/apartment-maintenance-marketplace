import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { LandingHero } from "@/components/landing/demo";
import { RepairPath } from "@/components/landing/path";
import { Skyline } from "@/components/building/skyline";
import { LanguageLink } from "@/components/shell/language-link";
import { Logo } from "@/components/shell/logo";
import { PublicHeader } from "@/components/shell/public-header";
import { ButtonLink } from "@/components/ui/button";
import { getViewer } from "@/server/session";
import { searchable } from "@/server/site";

const roles = ["TENANT", "OWNER", "WORKER"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { alternates: await searchable("") };
}

export default async function LandingPage() {
  const [viewer, { landing }, t, nav, names] = await Promise.all([getViewer(), getMessages(), getTranslations("landing"), getTranslations("nav"), getTranslations("roles")]);
  return (
    <>
      {/* The top of the evening sky below, so that header and picture are one. */}
      <div className="bg-sky-1 text-white [--focus:white]">
        <PublicHeader onDusk>
          {viewer ? (
            <ButtonLink href="/dashboard" look="outlineOnDusk">
              {nav("openHome")}
            </ButtonLink>
          ) : (
            <ButtonLink href="/login" look="outlineOnDusk">
              {nav("logIn")}
            </ButtonLink>
          )}
        </PublicHeader>
      </div>

      <main id="content" tabIndex={-1} className="outline-none">
        <div className="dusk relative overflow-hidden border-b-8 border-wall-deep">
          <Skyline className="max-lg:hidden" />
          <NextIntlClientProvider messages={{ landing }}>
            <LandingHero>
              <h1 className="max-w-[11em] text-hero font-extrabold">{t("title")}</h1>
              <p className="mt-5 max-w-[34em] text-lg">{t("lead")}</p>
              <div className="mt-7 flex flex-wrap gap-3">
                <ButtonLink href={viewer ? "/dashboard" : "/register"} look="onDusk">
                  {viewer ? nav("openHome") : t("start")}
                </ButtonLink>
                <ButtonLink href="#how" look="outlineOnDusk">
                  {t("how")}
                </ButtonLink>
              </div>
            </LandingHero>
          </NextIntlClientProvider>
        </div>

        <section id="how" className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-24">
          <h2 className="text-title">{t("pathTitle")}</h2>
          <p className="mb-10 mt-2 text-lg text-muted">{t("pathText")}</p>
          <RepairPath />
        </section>

        <section className="bg-white">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="text-title">{t("privacyTitle")}</h2>
            <dl className="mt-8 grid gap-x-10 gap-y-8 md:grid-cols-3">
              {(["privacy1", "privacy2", "privacy3"] as const).map((key) => (
                <div key={key} className="border-t-2 border-ink pt-4">
                  <dt className="font-display text-item font-bold">{t(key)}</dt>
                  <dd className="mt-1.5 text-muted">{t(`${key}Text`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="bg-wall-deep text-white [--focus:white]">
          <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 lg:py-20">
            <h2 className="text-title">{t("startTitle")}</h2>
            <div className="mt-8 grid gap-x-10 gap-y-10 md:grid-cols-3">
              {roles.map((role) => (
                <div key={role} className="grid content-between gap-5 border-t-2 border-white/40 pt-4">
                  <div>
                    <h3 className="text-item">{names(role)}</h3>
                    <p className="mt-1.5 text-sky-5">{t(`start${role}`)}</p>
                  </div>
                  <ButtonLink href={{ pathname: "/register", query: { role: role.toLowerCase() } }} look="onDusk" className="justify-self-start">
                    {t(`startAction${role}`)}
                  </ButtonLink>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-wall-deep px-5 text-white sm:px-8 [--focus:white]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-white/20 py-6">
          <Logo href="/" onDusk />
          <LanguageLink />
        </div>
      </footer>
    </>
  );
}
