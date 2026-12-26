import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { auth, authOptions, resetLinkWorks } from "@/server/auth";
import { db } from "@/server/db";
import { linkIn, openMailbox } from "./mailbox";

// Next.js runs this after it has answered. There is no Next.js here, so it starts at once and nobody waits for it.
vi.mock("next/server", () => ({ after: (work: () => Promise<void>) => void work() }));

const origin = "http://localhost:3000";
const password = "a-good-password";
const newPassword = "a-better-password";

let box: Awaited<ReturnType<typeof openMailbox>>;
beforeAll(async () => {
  box = await openMailbox();
  process.env.RESEND_BASE_URL = box.url;
});
afterEach(() => {
  box.status = 200;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(() => box.close());

function post(path: string, body: object, headers: Record<string, string> = {}, server: { handler: (request: Request) => Promise<Response> } = auth) {
  return server.handler(
    new Request(`${origin}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify(body) }),
  );
}

async function register(name = "Lina") {
  const email = `${randomUUID()}@example.test`;
  await post("/sign-up/email", { name, email, password });
  return { email, user: await db.user.findUniqueOrThrow({ where: { email } }) };
}

const ask = (email: string, locale = "en", headers = {}) => post("/request-password-reset", { email, redirectTo: `/${locale}/reset-password` }, headers);
const mailsTo = (email: string) => box.mails.filter(({ to }) => to === email);

/** Waits until this person has so many mails, and gives the newest one. */
async function mail(email: string, count = 1) {
  await vi.waitFor(() => expect(mailsTo(email)).toHaveLength(count), 5_000);
  return mailsTo(email).at(-1)!;
}
const tokenIn = (message: Awaited<ReturnType<typeof mail>>) => linkIn(message).split("/").at(-1)!;
const reset = (token: string, chosen = newPassword) => post("/reset-password", { token, newPassword: chosen });
const logIn = async (email: string, attempt: string) => (await post("/sign-in/email", { email, password: attempt })).status;

describe("a forgotten password", () => {
  test("the link in the mail sets a new one, and works once", async () => {
    const { email } = await register();
    expect((await ask(email.toUpperCase())).status).toBe(200);
    const message = await mail(email);
    expect(linkIn(message)).toMatch(new RegExp(`^${origin}/en/reset-password/\\w{20,}$`));
    expect(message.html).toContain(`href="${linkIn(message)}"`);
    expect(message.from).toBe("Siyana <no-reply@example.test>");

    const token = tokenIn(message);
    expect(await resetLinkWorks(token)).toBe(true);
    expect((await reset(token)).status).toBe(200);
    expect([await logIn(email, newPassword), await logIn(email, password)]).toEqual([200, 401]);

    expect(await resetLinkWorks(token)).toBe(false);
    const again = await reset(token, "a-third-password");
    expect([again.status, (await again.json()).code]).toEqual([400, "INVALID_TOKEN"]);
    expect(await logIn(email, newPassword)).toBe(200);
  });

  test("a new password logs every device out and ends the other links", async () => {
    const { email, user } = await register();
    await ask(email);
    const first = tokenIn(await mail(email));
    await ask(email);
    const second = tokenIn(await mail(email, 2));
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);

    expect((await reset(first)).status).toBe(200);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    expect(await resetLinkWorks(second)).toBe(false);
    expect((await reset(second)).status).toBe(400);
  });

  test("a new password chosen in the account ends the links too", async () => {
    const { email } = await register();
    await ask(email);
    const token = tokenIn(await mail(email));
    const login = await post("/sign-in/email", { email, password });
    const cookie = login.headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");

    const wrong = await post("/change-password", { currentPassword: "not-my-password", newPassword }, { cookie });
    expect([wrong.status, await resetLinkWorks(token)]).toEqual([400, true]);
    expect((await post("/change-password", { currentPassword: password, newPassword, revokeOtherSessions: true }, { cookie })).status).toBe(200);
    expect(await resetLinkWorks(token)).toBe(false);
    expect((await reset(token, "a-third-password")).status).toBe(400);
    expect(await logIn(email, newPassword)).toBe(200);
  });

  test("the link works for an hour", async () => {
    const { email, user } = await register();
    await ask(email);
    const token = tokenIn(await mail(email));
    const { id, expiresAt } = await db.verification.findFirstOrThrow({ where: { value: user.id } });
    expect(Math.round((expiresAt.getTime() - Date.now()) / 60_000)).toBe(60);

    await db.verification.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await resetLinkWorks(token)).toBe(false);
    expect((await reset(token)).status).toBe(400);
    expect(await logIn(email, password)).toBe(200);
  });

  test("a password that is too short does not use the link up", async () => {
    const { email } = await register();
    await ask(email);
    const token = tokenIn(await mail(email));
    expect(await (await reset(token, "short")).json()).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
    expect((await reset(token)).status).toBe(200);
  });

  test("an account that is switched off stays off", async () => {
    const { email } = await register();
    await db.user.update({ where: { email }, data: { isActive: false } });
    await ask(email);
    await reset(tokenIn(await mail(email)));
    expect(await logIn(email, newPassword)).toBe(403);
  });

  test("the mail is in the language of the page", async () => {
    const { email } = await register();
    await ask(email, "ar");
    const message = await mail(email);
    expect(message.html).toContain('dir="rtl"');
    expect(message.subject).toMatch(/[\u0600-\u06ff]/);
    expect(linkIn(message)).toContain("/ar/reset-password/");
  });
});

describe("what strangers can do with it", () => {
  test("the answer is the same whether or not the address has an account", async () => {
    const { email } = await register();
    const known = await ask(email);
    const unknown = await ask("nobody@example.test");
    expect([known.status, await known.json()]).toEqual([unknown.status, await unknown.json()]);
    await mail(email);
    expect(mailsTo("nobody@example.test")).toEqual([]);
  });

  test("it is also the same when the mail cannot be sent, and the log does not name the person", async () => {
    const { email } = await register();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    box.status = 403;
    expect((await ask(email)).status).toBe(200);
    await vi.waitFor(() => expect(log).toHaveBeenCalled(), 5_000);
    const said = log.mock.calls.flat().map(String).join(" ");
    expect(said).toContain("403 validation_error");
    expect(said).not.toContain(email);
  });

  test("a name cannot smuggle words or links into the mail", async () => {
    const { email } = await register('Win <a href="https://evil.test">here</a>');
    await ask(email);
    expect(JSON.stringify(await mail(email))).not.toMatch(/evil|Win/);
  });

  test("the link always leads to this site", async () => {
    const { email } = await register();
    await ask(email, "en", { host: "evil.test", "x-forwarded-host": "evil.test", "x-forwarded-proto": "https" });
    expect(linkIn(await mail(email)).startsWith(`${origin}/en/`)).toBe(true);
    await post("/request-password-reset", { email, redirectTo: "https://evil.test/en/" });
    expect(linkIn(await mail(email, 2)).startsWith(`${origin}/`)).toBe(true);
  });

  test("nobody gets more than three mails an hour", async () => {
    const { email, user } = await register();
    for (let count = 0; count < 5; count++) expect((await ask(email)).status).toBe(200);
    await mail(email, 3);
    expect(await db.verification.count({ where: { value: user.id } })).toBe(3);
    // An hour later there is room again.
    await db.verification.updateMany({ where: { value: user.id }, data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
    await ask(email);
    await mail(email, 4);
  });

  test("one visitor can ask five times an hour", async () => {
    const limited = betterAuth({ ...authOptions, rateLimit: { ...authOptions.rateLimit, enabled: true } });
    const visitor = { "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}` };
    const attempt = () => post("/request-password-reset", { email: "nobody@example.test" }, visitor, limited);
    const answers: Response[] = [];
    for (let count = 0; count < 6; count++) answers.push(await attempt());
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 429]);
    expect(Number(answers[5].headers.get("x-retry-after"))).toBeGreaterThan(3500);
  });

  test("the database does not hold the link itself", async () => {
    const { email, user } = await register();
    await ask(email);
    const token = tokenIn(await mail(email));
    expect(JSON.stringify(await db.verification.findMany({ where: { value: user.id } }))).not.toContain(token);
  });
});

test.each(["RESEND_API_KEY", "MAIL_FROM", "BETTER_AUTH_URL"])("without %s nobody can ask for a link", async (setting) => {
  vi.stubEnv(setting, "");
  vi.resetModules();
  const { authOptions: options } = await import("@/server/auth");
  expect("sendResetPassword" in options.emailAndPassword).toBe(false);
});
