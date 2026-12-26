import { unreadCount } from "@/server/queries/notifications";
import { getViewer } from "@/server/session";

const headers = { "cache-control": "private, no-store" };

/** The number on the bell. Open pages ask for it again and again, so it stays small: no page, no texts. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401, headers });
  return Response.json({ unread: await unreadCount(viewer) }, { headers });
}
