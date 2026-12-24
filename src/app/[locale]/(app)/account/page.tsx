import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PasswordForm } from "@/components/account/password-form";
import { LogOutButton } from "@/components/shell/log-out";
import { Page, Panel, Section } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Fact, Facts } from "@/components/ui/facts";
import { TextField } from "@/components/ui/fields";
import { MAX_NAME } from "@/domain/account";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { saveName } from "@/server/actions/account";
import { requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("title") };
}

const languages = { ar: "العربية", en: "English" };

export default async function AccountPage() {
  const viewer = await requireViewer();
  const [t, ui, roles, locale] = await Promise.all([getTranslations("account"), getTranslations("ui"), getTranslations("roles"), getLocale()]);
  return (
    <Page title={t("title")} narrow>
      <Section title={t("details")}>
        <Panel>
          <Facts className="mb-5 sm:grid-cols-2 [&>*]:border-t-0 [&>*]:pt-0">
            <Fact label={t("email")}>
              <bdi>{viewer.email}</bdi>
            </Fact>
            <Fact label={t("role")}>{roles(viewer.role)}</Fact>
          </Facts>
          <ActionForm action={saveName} keep className="grid gap-5">
            <TextField name="name" autoComplete="name" label={t("name")} hint={t("nameHint")} maxLength={MAX_NAME} defaultValue={viewer.name} />
            <SubmitButton look="secondary" className="justify-self-start">
              {ui("save")}
            </SubmitButton>
          </ActionForm>
        </Panel>
      </Section>

      <Section title={t("language")}>
        <nav aria-label={t("language")} className="flex flex-wrap gap-2.5">
          {routing.locales.map((code) => (
            <Link
              key={code}
              href="/account"
              locale={code}
              lang={code}
              hrefLang={code}
              aria-current={code === locale ? "true" : undefined}
              className="inline-flex min-h-11 items-center rounded-control border-[1.5px] border-field bg-white px-5 font-medium transition-colors hover:border-ink aria-[current=true]:border-plate aria-[current=true]:bg-plate aria-[current=true]:text-white"
            >
              {languages[code]}
            </Link>
          ))}
        </nav>
      </Section>

      <Section title={t("password")}>
        <Panel>
          <p className="mb-5 text-muted">{t("otherDevices")}</p>
          <PasswordForm />
        </Panel>
      </Section>

      <LogOutButton className="mt-8 lg:hidden" />
    </Page>
  );
}
