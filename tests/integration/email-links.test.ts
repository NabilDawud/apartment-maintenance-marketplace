import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { auth, authOptions, resetLinkWorks } from "@/server/auth";
import { db } from "@/server/db";
import { addressOf, emailOf } from "@/server/email-links";
import { linkIn, openMailbox, type Mail } from "./mailbox";

// Next.js runs this after it has answered. There is no Next.js here, so it starts at once and nobody waits for it.
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void work() }));

const origin = "http://localhost:3000";
const password = "a-good-password";

let box: Awaited<ReturnType<typeof openMailbox>>;
beforeAll(async () => {
  box = await openMailbox();
  process.env.RESEND_BASE_URL = box.url;
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => box.close());

type Server = { handler: (request: Request) => Promise<Response> };

function post(path: string, body: object, headers: Record<string, string> = {}, server: Server = auth) {
  return server.handler(
    new Request(`${origin}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify(body) }),
  );
}
const cookieOf = (response: Response) => ({ cookie: response.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ") });
const newAddress = () => `${randomUUID()}@example.test`;

async function register(name = "Lina") {
  const email = newAddress();
  const session = cookieOf(await post("/sign-up/email", { name, email, password }));
  const { id } = await db.user.findUniqueOrThrow({ where: { email } });
  return { id, email, session };
}
type Person = Awaited<ReturnType<typeof register>>;

const sendLink = ({ session }: Person, locale = "en") => post("/send-email-link", { locale }, session);
const change = ({ session }: Person, email: string, currentPassword = password) => post("/send-new-email-link", { email, currentPassword, locale: "en" }, session);
const confirm = (token: string) => post("/confirm-email", { token, locale: "en" });
const logIn = async (email: string, attempt = password) => (await post("/sign-in/email", { email, password: attempt })).status;
const result = async (response: Response) => [response.status, (await response.json()).code];
const mailsTo = (email: string) => box.mails.filter(({ to }) => to === email);

async function mail(email: string, count = 1) {
  await vi.waitFor(() => expect(mailsTo(email)).toHaveLength(count), 5_000);
  return mailsTo(email).at(-1)!;
}
const tokenIn = (message: Mail) => linkIn(message).split("/").at(-1)!;

describe("confirming the address of an account", () => {
  test("the link in the mail confirms it, and works once", async () => {
    const person = await register();
    expect(await emailOf(person.id)).toEqual({ email: person.email, isConfirmed: false, sentTo: null });
    expect((await sendLink(person)).status).toBe(200);
    const message = await mail(person.email);
    expect(linkIn(message)).toMatch(new RegExp(`^${origin}/en/confirm-email/[\\w-]{43}$`));
    expect(message.html).toContain(`href="${linkIn(message)}"`);
    expect(await emailOf(person.id)).toEqual({ email: person.email, isConfirmed: false, sentTo: person.email });

    const token = tokenIn(message);
    // Looking at it does not use it up.
    expect([await addressOf(token), await addressOf(token)]).toEqual([person.email, person.email]);
    expect((await confirm(token)).status).toBe(200);
    expect(await emailOf(person.id)).toEqual({ email: person.email, isConfirmed: true, sentTo: null });
    expect(await addressOf(token)).toBeNull();
    expect(await result(await confirm(token))).toEqual([400, "INVALID_TOKEN"]);
    // Nothing moved, so there is nothing to tell the address.
    expect(mailsTo(person.email)).toHaveLength(1);
  });

  test("the mail is in the language of the page", async () => {
    const person = await register();
    await sendLink(person, "ar");
    const message = await mail(person.email);
    expect(message.html).toContain('dir="rtl"');
    expect(message.subject).toMatch(/[\u0600-\u06ff]/);
    expect(linkIn(message)).toContain("/ar/confirm-email/");
  });

  test("a new password from a mail confirms it too", async () => {
    const person = await register();
    await post("/request-password-reset", { email: person.email, redirectTo: "/en/reset-password" });
    await post("/reset-password", { token: tokenIn(await mail(person.email)), newPassword: "a-better-password" });
    expect(await emailOf(person.id)).toMatchObject({ isConfirmed: true });
  });
});

describe("changing the address", () => {
  test("the account keeps the old one until the new one is confirmed", async () => {
    const person = await register();
    const wanted = newAddress();
    expect((await change(person, wanted.toUpperCase())).status).toBe(200);
    const token = tokenIn(await mail(wanted));
    expect(await emailOf(person.id)).toEqual({ email: person.email, isConfirmed: false, sentTo: wanted });
    expect([await logIn(person.email), await logIn(wanted)]).toEqual([200, 401]);

    expect((await confirm(token)).status).toBe(200);
    expect(await emailOf(person.id)).toEqual({ email: wanted, isConfirmed: true, sentTo: null });
    expect([await logIn(person.email), await logIn(wanted)]).toEqual([401, 200]);

    // The old address is told, but not where the account went.
    const told = await mail(person.email);
    expect(told.text).not.toContain("http");
    expect(JSON.stringify(told)).not.toContain(wanted);
  });

  test("it needs the password, a login and a real address", async () => {
    const person = await register();
    const wanted = newAddress();
    expect(await result(await change(person, wanted, "not-my-password"))).toEqual([400, "INVALID_PASSWORD"]);
    expect(await result(await change(person, "lina@"))).toEqual([400, "VALIDATION_ERROR"]);
    expect(await result(await change(person, `${"a".repeat(250)}@example.test`))).toEqual([400, "VALIDATION_ERROR"]);
    expect((await change({ ...person, session: { cookie: "" } }, wanted)).status).toBe(401);
    expect((await sendLink({ ...person, session: { cookie: "" } })).status).toBe(401);
    expect(await db.emailLink.count({ where: { userId: person.id } })).toBe(0);
    expect(mailsTo(wanted)).toEqual([]);
  });

  test("the address of another account is refused, also when it was taken in the meantime", async () => {
    const [person, other] = [await register(), await register()];
    expect(await result(await change(person, other.email))).toEqual([400, "EMAIL_TAKEN"]);
    const wanted = newAddress();
    await change(person, wanted);
    const token = tokenIn(await mail(wanted));
    await post("/sign-up/email", { name: "Quick", email: wanted, password });
    expect(await result(await confirm(token))).toEqual([400, "EMAIL_TAKEN"]);
    expect(await emailOf(person.id)).toMatchObject({ email: person.email, isConfirmed: false });
  });

  test("links to a new password that went to the old address end", async () => {
    const person = await register();
    await post("/request-password-reset", { email: person.email, redirectTo: "/en/reset-password" });
    const reset = tokenIn(await mail(person.email));
    const wanted = newAddress();
    await change(person, wanted);
    const token = tokenIn(await mail(wanted));
    expect(await resetLinkWorks(reset)).toBe(true);
    await confirm(token);
    expect(await resetLinkWorks(reset)).toBe(false);
  });
});

describe("which links work", () => {
  test("only the newest one, for one day", async () => {
    const person = await register();
    await sendLink(person);
    const first = tokenIn(await mail(person.email));
    await sendLink(person);
    const second = tokenIn(await mail(person.email, 2));
    expect([await addressOf(first), await addressOf(second)]).toEqual([null, person.email]);
    expect(await result(await confirm(first))).toEqual([400, "INVALID_TOKEN"]);
    await db.emailLink.updateMany({ where: { userId: person.id }, data: { createdAt: new Date(Date.now() - 24 * 60 * 60_000 - 1000) } });
    expect(await addressOf(second)).toBeNull();
    expect(await result(await confirm(second))).toEqual([400, "INVALID_TOKEN"]);
  });

  test("a new password ends them, so a stranger cannot take the account over later", async () => {
    for (const how of ["account", "mail"]) {
      const person = await register();
      const wanted = newAddress();
      await change(person, wanted);
      const token = tokenIn(await mail(wanted));
      if (how === "account") await post("/change-password", { currentPassword: password, newPassword: "a-better-password" }, person.session);
      else {
        await post("/request-password-reset", { email: person.email, redirectTo: "/en/reset-password" });
        await post("/reset-password", { token: tokenIn(await mail(person.email)), newPassword: "a-better-password" });
      }
      expect(await logIn(person.email, "a-better-password"), how).toBe(200);
      expect(await result(await confirm(token)), how).toEqual([400, "INVALID_TOKEN"]);
      expect((await emailOf(person.id)).email, how).toBe(person.email);
    }
  });

  test("not for an account that is switched off", async () => {
    const person = await register();
    await sendLink(person);
    const token = tokenIn(await mail(person.email));
    await db.user.update({ where: { id: person.id }, data: { isActive: false } });
    expect(await addressOf(token)).toBeNull();
    expect(await result(await confirm(token))).toEqual([400, "INVALID_TOKEN"]);
  });

  test("two presses at the same moment use it once", async () => {
    const person = await register();
    const wanted = newAddress();
    await change(person, wanted);
    const token = tokenIn(await mail(wanted));
    const answers = await Promise.all([confirm(token), confirm(token), confirm(token)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 400, 400]);
    await mail(person.email);
    expect(mailsTo(person.email)).toHaveLength(1);
  });

  test("the database does not hold the link itself", async () => {
    const person = await register();
    await sendLink(person);
    const token = tokenIn(await mail(person.email));
    expect(JSON.stringify(await db.emailLink.findMany({ where: { userId: person.id } }))).not.toContain(token);
  });
});

describe("limits", () => {
  test("one account gets five links a day, also when it asks for them at the same moment", async () => {
    const person = await register();
    const answers = await Promise.all(Array.from({ length: 7 }, () => sendLink(person)));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 200, 200, 200, 200, 400, 400]);
    expect(await result(await sendLink(person))).toEqual([400, "TOO_MANY_LINKS"]);
    await mail(person.email, 5);
    expect(await db.emailLink.count({ where: { userId: person.id, endedAt: null } })).toBe(1);
    // A day later there is room again.
    await db.emailLink.updateMany({ where: { userId: person.id }, data: { createdAt: new Date(Date.now() - 25 * 60 * 60_000) } });
    expect((await sendLink(person)).status).toBe(200);
  });

  test("one address gets five a day, whoever asks", async () => {
    const wanted = newAddress();
    const people = await Promise.all(Array.from({ length: 6 }, () => register()));
    const answers = [];
    for (const person of people) answers.push((await change(person, wanted)).status);
    expect(answers).toEqual([200, 200, 200, 200, 200, 400]);
    await mail(wanted, 5);
  });

  test("the password cannot be tried many times", async () => {
    const limited = betterAuth({ ...authOptions, rateLimit: { ...authOptions.rateLimit, enabled: true } });
    const { session } = await register();
    const visitor = { ...session, "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}` };
    const answers = [];
    for (let count = 0; count < 6; count++) answers.push((await post("/send-new-email-link", { email: newAddress(), currentPassword: "a-guess", locale: "en" }, visitor, limited)).status);
    expect(answers).toEqual([400, 400, 400, 400, 400, 429]);
  });

  test("a name cannot smuggle words or links into the mails", async () => {
    const person = await register('Win <a href="https://evil.test">here</a>');
    const wanted = newAddress();
    await change(person, wanted);
    const message = await mail(wanted);
    await confirm(tokenIn(message));
    expect(JSON.stringify([message, await mail(person.email)])).not.toMatch(/evil|Win/);
  });
});

test("without the settings for mail these addresses do not exist", async () => {
  vi.stubEnv("RESEND_API_KEY", "");
  vi.resetModules();
  const { auth: other } = await import("@/server/auth");
  for (const path of ["/send-email-link", "/send-new-email-link", "/confirm-email"]) expect((await post(path, { locale: "en" }, {}, other)).status).toBe(404);
});
