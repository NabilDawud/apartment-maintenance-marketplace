import { createTranslator } from "next-intl";
import { notificationPath, type NotificationKey, type NotificationParams } from "@/domain/notifications";
import { isPushService } from "@/domain/push";
import ar from "@/messages/ar.json";
import en from "@/messages/en.json";
import { db } from "./db";

/** The key that browsers need to turn notifications on, or null when this installation does not send any. */
export const pushKey = () => (process.env.VAPID_PRIVATE_KEY && process.env.VAPID_PUBLIC_KEY) || null;
export const canPush = () => pushKey() !== null;

/** What the browser shows, see public/sw.js. It can be read on a locked screen: no names, prices or addresses. */
type Message = { title: string; body: string; lang: string; dir: "rtl" | "ltr"; url: string; tag: string };

type Row = { id: string; messageKey: string; resourceId: string; parameters: unknown };

function messageFor(row: Row, language: string): Message {
  const locale = language === "en" ? "en" : "ar";
  const t = createTranslator({ locale, messages: locale === "ar" ? (ar as typeof en) : en, namespace: "notifications" });
  const params = (row.parameters ?? {}) as NotificationParams;
  return {
    title: params.isUrgent ? t("urgent") : t(`text.${row.messageKey as "workerOfferSubmitted"}`),
    body: params.requestTitle ?? "",
    lang: locale,
    dir: locale === "ar" ? "rtl" : "ltr",
    url: `/${locale}${notificationPath(row.messageKey as NotificationKey, row.resourceId, params)}`,
    tag: row.id,
  };
}

const NEW = 60 * 60 * 1000;

type Device = { id: string; endpoint: string; p256dh: string; auth: string };

/** Sends one message. When that fails, the log says why, without the address of the device. */
async function send({ id, endpoint, p256dh, auth }: Device, message: Message) {
  if (!isPushService(endpoint)) return;
  const { host } = new URL(endpoint);
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, BETTER_AUTH_URL } = process.env;
  try {
    const { generateRequestDetails } = await import("web-push");
    const { headers, body } = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
      vapidDetails: {
        // Where the browser makers can ask who sends this. They want a public address.
        subject: BETTER_AUTH_URL?.startsWith("https://") ? BETTER_AUTH_URL : "https://example.com",
        publicKey: VAPID_PUBLIC_KEY!,
        privateKey: VAPID_PRIVATE_KEY!,
      },
      // A phone that is off gets it within a day. Later it would only be old news.
      TTL: 24 * 60 * 60,
      urgency: "high",
    });
    // Our own request instead of the library's: with a time limit for the whole answer, and never to another address.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: Object.entries(headers).map(([name, value]) => [name, String(value)] as [string, string]),
      body: new Uint8Array(body),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();
    if (response.ok) return;
    // The browser no longer has this address: notifications were blocked, or its data was deleted. Shortly after a
    // browser signed up, its maker may not know it everywhere yet, so a new device gets another chance.
    const isGone = response.status === 404 || response.status === 410;
    const removed = isGone && (await db.pushDevice.deleteMany({ where: { id, createdAt: { lt: new Date(Date.now() - NEW) } } })).count;
    if (!removed) console.error(`A device was not reached. ${host} answered ${response.status}`);
  } catch (error) {
    console.error(`A device was not reached. ${host}: ${error instanceof Error ? error.name : "unknown"}`);
  }
}

const AT_ONCE = 20;

/** Tells the devices of the recipients. Only about notifications that are really saved, so not after an action was undone. */
export async function sendPushes(ids: string[]) {
  try {
    const rows = await db.notification.findMany({ where: { id: { in: ids } }, select: { id: true, recipientId: true, messageKey: true, resourceId: true, parameters: true } });
    const devices = await db.pushDevice.findMany({
      where: { session: { userId: { in: rows.map((row) => row.recipientId) }, expiresAt: { gt: new Date() }, user: { isActive: true } } },
      select: { id: true, endpoint: true, p256dh: true, auth: true, locale: true, session: { select: { userId: true } } },
    });
    const messages = rows.flatMap((row) => devices.filter((device) => device.session.userId === row.recipientId).map((device) => ({ device, message: messageFor(row, device.locale) })));
    for (let start = 0; start < messages.length; start += AT_ONCE) await Promise.all(messages.slice(start, start + AT_ONCE).map(({ device, message }) => send(device, message)));
  } catch (error) {
    console.error(`Devices were not told. ${error instanceof Error ? error.name : "unknown"}`);
  }
}
