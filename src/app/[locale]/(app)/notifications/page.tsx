import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Empty, Page } from "@/components/shell/page";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { pageNumber, Pages } from "@/components/ui/pages";
import { formatDate, formatDateTime } from "@/domain/dates";
import type { NotificationKey, NotificationParams } from "@/domain/notifications";
import { isolate } from "@/i18n/names";
import { Link } from "@/i18n/navigation";
import { markAllRead, openNotification } from "@/server/actions/account";
import { listNotifications, unreadCount } from "@/server/queries/notifications";
import { pushKey } from "@/server/push";
import { deviceOf } from "@/server/services/devices";
import { getLogin, requireViewer } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notifications"))("title") };
}

export default async function NotificationsPage({ searchParams }: PageProps<"/[locale]/notifications">) {
  const viewer = await requireViewer();
  const page = pageNumber((await searchParams).page);
  const [t, ui, requests, request, locale, unread, { rows, hasMore }] = await Promise.all([
    getTranslations("notifications"),
    getTranslations("ui"),
    getTranslations("requests"),
    getTranslations("request"),
    getLocale(),
    unreadCount(viewer),
    listNotifications(viewer, page),
  ]);

  const [device, login] = await Promise.all([getTranslations("device"), getLogin()]);
  /** Offered to everybody who gets such notifications and has not turned them on here. */
  const canTurnOn = login && pushKey() && viewer.role !== "SUPER_ADMIN" && !(await deviceOf(login.id));

  /** Which request or unit it is about. */
  const about = ({ requestTitle, unitLabel, buildingName, rating }: NotificationParams) => {
    const unit = unitLabel && isolate(unitLabel);
    return [
      requestTitle && isolate(requestTitle),
      unit && (buildingName ? requests("place", { building: isolate(buildingName), unit }) : requests("unit", { unit })),
      rating && request("stars", { count: rating }),
    ]
      .filter(Boolean)
      .join(locale === "ar" ? "، " : ", ");
  };

  return (
    <Page
      narrow
      title={t("title")}
      intro={
        canTurnOn && (
          <Link href="/account#device" className="inline-flex min-h-11 items-center text-plate underline decoration-plate/40 underline-offset-4 hover:decoration-plate">
            {device("link")}
          </Link>
        )
      }
      actions={
        unread > 0 && (
          <ActionForm action={markAllRead}>
            <SubmitButton look="secondary">{t("readAll")}</SubmitButton>
          </ActionForm>
        )
      }
    >
      {rows.length ? (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map((row) => {
            const key = `text.${row.messageKey as NotificationKey}` as const;
            const date = formatDateTime(row.createdAt, locale);
            return (
              <li key={row.id}>
                <ActionForm action={openNotification} fields={{ notificationId: row.id }}>
                  <button type="submit" className="group grid w-full grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-4 text-start">
                    <span aria-hidden className={`mt-2 size-3 rounded-[2px] ${row.isRead ? "" : "bg-plate"}`} />
                    <span>
                      <span className={`block text-lg leading-snug underline-offset-4 group-hover:underline ${row.isRead ? "" : "font-semibold"}`}>
                        {!row.isRead && <span className="sr-only">{t("new")}: </span>}
                        {t.has(key) ? t(key, { decision: row.params.decision ?? "", name: isolate(row.params.personName ?? ""), day: row.params.day ? formatDate(new Date(row.params.day), locale) : "" }) : t("other")}
                      </span>
                      {about(row.params) && <span className="mt-0.5 block wrap-anywhere">{about(row.params)}</span>}
                      {row.params.reason && <span className="mt-0.5 block wrap-anywhere">{t("reason", { reason: isolate(row.params.reason) })}</span>}
                      <span className="mt-0.5 block text-sm text-muted">{row.params.actorName ? ui("byline", { name: isolate(row.params.actorName), date }) : date}</span>
                    </span>
                  </button>
                </ActionForm>
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty>{t("none")}</Empty>
      )}
      <Pages page={page} hasMore={hasMore} link={(toPage) => ({ pathname: "/notifications", query: toPage > 1 ? { page: String(toPage) } : {} })} />
    </Page>
  );
}
