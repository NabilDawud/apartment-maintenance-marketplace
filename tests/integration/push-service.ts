import { createECDH, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";

export type Push = { path: string; headers: Record<string, string>; body: string };

/** Stands in for the services of the browser makers: keeps every message, and gives them back to whoever asks. */
export async function openPushService() {
  const pushes: Push[] = [];
  const service = { pushes, url: "", close: () => void server.close() };
  const server = createServer(async (request, response) => {
    if (request.method === "GET") return response.setHeader("content-type", "application/json").end(JSON.stringify(pushes));
    const path = request.url!;
    pushes.push({ path, headers: request.headers as Record<string, string>, body: Buffer.concat(await request.toArray()).toString("base64") });
    if (path.startsWith("/moved/")) response.setHeader("location", "/elsewhere");
    // The real ones answer 201. The others are for a browser that is gone, and for a service in trouble.
    response.statusCode = path.startsWith("/gone/") ? 410 : path.startsWith("/broken/") ? 500 : path.startsWith("/moved/") ? 307 : 201;
    response.end();
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  service.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return service;
}

const { decrypt } = createRequire(createRequire(import.meta.url).resolve("web-push"))("http_ece") as {
  decrypt: (body: Buffer, keys: { version: string; privateKey: ReturnType<typeof createECDH>; authSecret: string }) => Buffer;
};

/** The part of a browser that gets messages: it has an address, and only its keys open what is sent there. */
export function fakeBrowser(url: string, folder = "browser") {
  const pair = createECDH("prime256v1");
  const auth = randomBytes(16).toString("base64url");
  const path = `/${folder}/${randomUUID()}`;
  return {
    path,
    device: { endpoint: url + path, p256dh: pair.generateKeys("base64url"), auth },
    /** Every message for this browser, opened. */
    read: (pushes: Push[]) =>
      pushes.filter((push) => push.path === path).map((push) => JSON.parse(decrypt(Buffer.from(push.body, "base64"), { version: "aes128gcm", privateKey: pair, authSecret: auth }).toString())),
  };
}
