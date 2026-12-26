import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EmailSettings } from "@/components/account/email-settings";
import { PasswordForm } from "@/components/account/password-form";
import { DeviceSwitch } from "@/components/device/device-switch";
import { LogOutButton } from "@/components/shell/log-out";
import { Page, Panel, Section } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Fact, Facts } from "@/components/ui/facts";
import { TextField } from "@/components/ui/fields";
import { MAX_NAME } from "@/domain/account";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { saveName } from "@/server/actions/account";
import { emailOf } from "@/server/email-links";
import { canSendMail } from "@/server/mail";
import { pushKey } from "@/server/push";
import { deviceOf } from "@/server/services/devices";
import { getLogin, requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("title") };
}

const languages = { ar: "العربية", en: "English" };

export default async function AccountPage() {
  const viewer = await requireViewer();
  const [t, ui, roles, device, locale, login] = await Promise.all([getTranslations("account"), getTranslations("ui"), getTranslations("roles"), getTranslations("device"), getLocale(), getLogin()]);
  const publicKey = pushKey();
  return (
    <Page title={t("title")} narrow>
      <Section title={t("details")}>
        <Panel>
          <Facts className="mb-5 sm:grid-cols-2 [&>*]:border-t-0 [&>*]:pt-0">
            {!canSendMail() && (
              <Fact label={t("email")}>
                <bdi>{viewer.email}</bdi>
              </Fact>
            )}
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

      {canSendMail() && (
        <Section title={t("emailTitle")} id="email">
          <Panel>
            <EmailSettings {...await emailOf(viewer.id)} />
          </Panel>
        </Section>
      )}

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

      {login && publicKey && viewer.role !== "SUPER_ADMIN" && (
        <Section title={device("title")} id="device">
          <Panel>
            <p className="mb-5 text-muted">
              {device("what", { role: viewer.role })} {device("computer")}
            </p>
            <DeviceSwitch publicKey={publicKey} saved={await deviceOf(login.id)} me={{ person: viewer.id, login: login.id, locale }} />
          </Panel>
        </Section>
      )}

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
