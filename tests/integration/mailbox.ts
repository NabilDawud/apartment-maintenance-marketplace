import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type Mail = { from: string; to: string; subject: string; text: string; html: string };

/** Stands in for Resend: keeps every mail that is sent to it, and gives them back to whoever asks. */
export async function openMailbox() {
  const mails: Mail[] = [];
  const box = { mails, status: 200, url: "", close: () => void server.close() };
  const server = createServer(async (request, response) => {
    response.setHeader("content-type", "application/json");
    if (request.method === "GET") return response.end(JSON.stringify(mails));
    const body = JSON.parse(Buffer.concat(await request.toArray()).toString());
    // The real one refuses these two as well.
    const refused = !request.headers.authorization?.startsWith("Bearer ") ? 401 : !request.headers["user-agent"] ? 403 : box.status;
    response.statusCode = request.url === "/emails" ? refused : 404;
    if (response.statusCode === 200) mails.push(body);
    response.end(JSON.stringify(response.statusCode === 200 ? { id: "1" } : { name: "validation_error", message: `Not allowed to write to ${body.to}` }));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  server.unref();
  box.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return box;
}

export const linkIn = (mail: Mail) => /https?:\/\/\S+/.exec(mail.text)![0];
