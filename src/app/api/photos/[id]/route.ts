import { getPicture } from "@/server/photo-store";
import { pictureFor } from "@/server/queries/photos";
import { getViewer } from "@/server/session";

// The browser may keep a picture, but asks here every time whether this person may still see it.
const headers = { "cache-control": "private, no-cache" };
const nothing = (status: number) => new Response(null, { status, headers: { "cache-control": "private, no-store" } });

/** A photo of a problem, for the people who may see it. A picture never changes, so its id is enough to recognize it. */
export async function GET(request: Request, { params }: RouteContext<"/api/photos/[id]">) {
  const viewer = await getViewer();
  if (!viewer) return nothing(401);
  const { id } = await params;
  const url = id.length > 64 || id.includes("\0") ? null : await pictureFor(viewer, id);
  if (!url) return nothing(404);
  const etag = `"${id}"`;
  if (request.headers.get("if-none-match")?.includes(etag)) return new Response(null, { status: 304, headers: { ...headers, etag } });
  try {
    const picture = await getPicture(url);
    return picture ? new Response(picture, { headers: { ...headers, etag, "content-type": "image/jpeg" } }) : nothing(404);
  } catch (error) {
    console.error(`A photo was not read. ${error instanceof Error ? error.message : "unknown"}`);
    return nothing(503);
  }
}
