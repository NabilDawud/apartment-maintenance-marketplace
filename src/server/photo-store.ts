/**
 * The private store for photos, at Vercel Blob. Nobody can open a picture there without the key of this app.
 * The library is loaded only when it is needed: most pages have nothing to do with photos.
 */

/** Whether this installation has a store. Vercel sets one of the two when a store is connected to the project. */
export const hasPhotoStore = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

const inTime = () => ({ abortSignal: AbortSignal.timeout(10_000) });

const pathOf = (id: string) => `photos/${id}.jpg`;

/** Saves a picture and returns its address, which only this app can open. */
export async function putPicture(id: string, picture: Buffer) {
  const { put } = await import("@vercel/blob");
  const { url } = await put(pathOf(id), picture, { access: "private", contentType: "image/jpeg", addRandomSuffix: false, ...inTime() });
  return url;
}

/** The picture, or null when it is not there. */
export async function getPicture(url: string) {
  const { get } = await import("@vercel/blob");
  const found = await get(url, { access: "private", ...inTime() });
  return found?.stream ? new Response(found.stream).arrayBuffer() : null;
}

/** Deletes pictures. One that is not there is fine. */
export async function deletePictures(ids: string[]) {
  const { del } = await import("@vercel/blob");
  await del(ids.map(pathOf), inTime());
}
