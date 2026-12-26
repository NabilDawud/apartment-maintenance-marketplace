import { getLocale, getTranslations } from "next-intl/server";
import { KeepDevice } from "@/components/device/keep-device";
import { LanguageLink } from "@/components/shell/language-link";
import { LogOutButton } from "@/components/shell/log-out";
import { Logo } from "@/components/shell/logo";
import { BottomMenu, SideMenu, TopLinks } from "@/components/shell/navigation";
import { UnreadProvider } from "@/components/shell/unread";
import { pushKey } from "@/server/push";
import { unreadCount } from "@/server/queries/notifications";
import { hasSeveralUnits } from "@/server/queries/properties";
import { getLogin, requireViewer } from "@/server/session";

export default async function AppLayout({ children }: LayoutProps<"/[locale]">) {
  const viewer = await requireViewer();
  const [unread, manyUnits, t, roles, locale, login] = await Promise.all([unreadCount(viewer), hasSeveralUnits(viewer), getTranslations("ui"), getTranslations("roles"), getLocale(), getLogin()]);
  return (
    <UnreadProvider saved={{ count: unread }}>
      {login && pushKey() && <KeepDevice person={viewer.id} login={login.id} locale={locale} />}
      <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
        <a href="#content" className="fixed start-4 top-2 z-50 -translate-y-20 rounded-control bg-ink px-4 py-2 font-medium text-white opacity-0 focus:translate-y-0 focus:opacity-100">
          {t("skip")}
        </a>
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-white px-5 py-1 lg:hidden">
          <Logo href="/dashboard" />
          <TopLinks />
        </header>
        <header className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-e border-line bg-white px-4 pb-4 pt-5 lg:flex">
          <div className="px-3">
            <Logo href="/dashboard" />
          </div>
          <div className="mt-6 flex-1">
            <SideMenu role={viewer.role} manyUnits={manyUnits} />
          </div>
          <div className="mt-6 border-t border-line pt-4">
            <p className="px-4 font-medium leading-snug">
              <bdi>{viewer.name}</bdi>
            </p>
            <p className="px-4 text-sm text-muted">{roles(viewer.role)}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between">
              <LogOutButton />
              <LanguageLink />
            </div>
          </div>
        </header>
        <main id="content" tabIndex={-1} className="min-h-dvh min-w-0 pb-20 outline-none lg:pb-0">
          {children}
        </main>
        <BottomMenu role={viewer.role} manyUnits={manyUnits} />
      </div>
    </UnreadProvider>
  );
}
