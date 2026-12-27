import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

/** Stands in for Vercel Blob: keeps the pictures, and gives them only to those who bring the key of the store. */
export async function openPhotoShop() {
  const pictures = new Map<string, Buffer>();
  const shop = { pictures, /** Refuses everything, like a store whose free limit is used up. */ isClosed: false, reads: 0, url: "", close: () => void server.close() };
  const server = createServer(async (request, response) => {
    const answer = (status: number, body: unknown) => {
      response.statusCode = status;
      response.setHeader("content-type", "application/json").end(JSON.stringify(body));
    };
    const { pathname, searchParams } = new URL(request.url!, shop.url);
    const body = Buffer.concat(await request.toArray());
    if (pathname === "/pictures") return answer(200, [...pictures.keys()]);
    if (request.headers.authorization !== `Bearer ${photoKey}`) return answer(403, { error: { code: "forbidden", message: "Access denied" } });
    if (shop.isClosed) return answer(403, { error: { code: "store_suspended", message: "This store has been suspended" } });
    if (request.method === "PUT") {
      const path = searchParams.get("pathname")!;
      if (request.headers["x-vercel-blob-access"] !== "private") return answer(400, { error: { code: "bad_request", message: "This store is private" } });
      pictures.set(path, body);
      return answer(200, { url: `${shop.url}/files/${path}`, downloadUrl: `${shop.url}/files/${path}?download=1`, pathname: path, contentType: "image/jpeg", contentDisposition: "inline", etag: '"1"' });
    }
    if (pathname === "/delete") {
      for (const path of (JSON.parse(body.toString()) as { urls: string[] }).urls) pictures.delete(path);
      return answer(200, null);
    }
    shop.reads++;
    const picture = pictures.get(pathname.replace("/files/", ""));
    if (!picture) return answer(404, {});
    response.setHeader("content-type", "image/jpeg").end(picture);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  shop.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return shop;
}

export const photoKey = "vercel_blob_rw_onlyfortests_onlyfortests";
