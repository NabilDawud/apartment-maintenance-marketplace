import { DomainError } from "@/domain/errors";
import { isPushService } from "@/domain/push";
import { db, isUniqueError } from "@/server/db";

type Device = { endpoint: string; p256dh: string; auth: string; locale: "ar" | "en" };

/** The keys of a browser: a point on a curve (65 bytes) and a secret (16 bytes), as the browser writes them. */
const isKeys = ({ p256dh, auth }: Device) => /^B[\w-]{86}$/.test(p256dh) && /^[\w-]{22}$/.test(auth);

/** Important notifications go to this browser from now on. Each login has one browser, and each browser one login. */
export async function saveDevice(sessionId: string, device: Device) {
  if (!isPushService(device.endpoint)) throw new DomainError("UNKNOWN_PUSH_SERVICE");
  if (!isKeys(device)) throw new DomainError("FAILED");
  try {
    await db.$transaction([db.pushDevice.deleteMany({ where: { OR: [{ sessionId }, { endpoint: device.endpoint }] } }), db.pushDevice.create({ data: { ...device, sessionId } })]);
  } catch (error) {
    // Two tabs of the same browser did this at the same moment. One of them is enough.
    if (!isUniqueError(error)) throw error;
  }
}

export async function removeDevice(sessionId: string) {
  await db.pushDevice.deleteMany({ where: { sessionId } });
}

/** The address of the browser that belongs to this login, or null. */
export async function deviceOf(sessionId: string) {
  return (await db.pushDevice.findUnique({ where: { sessionId }, select: { endpoint: true } }))?.endpoint ?? null;
}
