import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { afterEach, describe, expect, test, vi } from "vitest";
import { auth, authOptions } from "@/server/auth";
import { db } from "@/server/db";

const origin = "http://localhost:3000";
const password = "a-good-password";
const newEmail = () => `${randomUUID()}@example.test`;

afterEach(() => void vi.unstubAllEnvs());

type Server = { handler: (request: Request) => Promise<Response> };

function post(path: string, body: object, headers: Record<string, string> = {}, server: Server = auth) {
  return server.handler(
    new Request(`${origin}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin, ...headers }, body: JSON.stringify(body) }),
  );
}

async function register(over: object = {}) {
  const email = newEmail();
  const response = await post("/sign-up/email", { name: "Lina", email, password, ...over });
  const cookie = response.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");
  return { email, response, cookie, user: await db.user.findUnique({ where: { email } }) };
}

describe("registering", () => {
  test.each(["OWNER", "TENANT", "WORKER"])("a new account can be %s", async (role) => {
    expect((await register({ role })).user?.role).toBe(role);
  });

  test.each(["SUPER_ADMIN", "ADMIN", "", null, { set: "SUPER_ADMIN" }])("asking for the role %j gives a tenant", async (role) => {
    expect((await register({ role })).user?.role).toBe("TENANT");
  });

  test("an account always starts active, with a known language", async () => {
    const { user } = await register({ isActive: false, locale: "xx" });
    expect(user).toMatchObject({ isActive: true, locale: "ar" });
  });

  test.each(["", "   ", "\u200b\u200f", "x".repeat(81)])("the name %j is refused", async (name) => {
    const { response, user } = await register({ name });
    expect(response.status).toBe(400);
    expect(user).toBeNull();
  });

  test("a name keeps nothing that nobody can see", async () => {
    expect((await register({ name: "\u200f Lina\u0000\n H.\u200b" })).user?.name).toBe("Lina H.");
  });

  test("a registered email and a short password get their own answers", async () => {
    const { email } = await register();
    const again = await post("/sign-up/email", { name: "Lina", email: email.toUpperCase(), password });
    expect(await again.json()).toMatchObject({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" });
    const short = await post("/sign-up/email", { name: "Lina", email: newEmail(), password: "short" });
    expect(await short.json()).toMatchObject({ code: "PASSWORD_TOO_SHORT" });
  });
});

describe("an account's role", () => {
  test("cannot be changed through any profile update", async () => {
    const { cookie, user } = await register({ role: "TENANT" });
    expect((await post("/update-user", { role: "SUPER_ADMIN" }, { cookie })).status).toBe(404);
    const headers = new Headers({ cookie });
    for (const body of [{ role: "SUPER_ADMIN" }, { role: "OWNER", name: "Lina" }, { isActive: true }]) {
      await expect(auth.api.updateUser({ headers, body: body as { name: string } })).rejects.toThrow(/not allowed/);
    }
    expect(await db.user.findUnique({ where: { id: user!.id } })).toMatchObject({ role: "TENANT", isActive: true, name: "Lina" });
  });
});

describe("a deactivated account", () => {
  test("cannot sign in", async () => {
    const { email } = await register();
    await db.user.update({ where: { email }, data: { isActive: false } });
    const response = await post("/sign-in/email", { email, password });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "ACCOUNT_DISABLED" });
    expect(await db.session.count({ where: { user: { email } } })).toBe(1); // only the one from registering
  });
});

describe("signing in", () => {
  test("a wrong password and an unknown email get the same answer", async () => {
    const { email } = await register();
    const wrong = await post("/sign-in/email", { email, password: "another-password" });
    const unknown = await post("/sign-in/email", { email: newEmail(), password });
    expect([wrong.status, await wrong.json()]).toEqual([unknown.status, await unknown.json()]);
  });

  test("works on the addresses Vercel gives a preview, and not from other sites", async () => {
    vi.stubEnv("VERCEL_URL", "siyana-a1b2c3.vercel.app");
    vi.stubEnv("VERCEL_BRANCH_URL", "siyana-git-new-look.vercel.app");
    vi.resetModules();
    const { authOptions: options } = await import("@/server/auth");
    const preview = betterAuth({ ...options, baseURL: "https://siyana.example.test", advanced: { disableOriginCheck: false } });
    const { email } = await register();
    const from = async (address: string) => (await post("/sign-in/email", { email, password }, { origin: address }, preview)).status;
    for (const own of ["https://siyana.example.test", "https://siyana-a1b2c3.vercel.app", "https://siyana-git-new-look.vercel.app"]) expect(await from(own)).toBe(200);
    for (const other of ["https://another-project.vercel.app", "http://siyana-a1b2c3.vercel.app", "https://example.test"]) expect(await from(other)).toBe(403);
  });

  test("attempts are limited, and the count is kept in the database", async () => {
    const limited = betterAuth({ ...authOptions, rateLimit: { ...authOptions.rateLimit, enabled: true } });
    const visitor = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 256)).join(".")}`;
    const attempt = async (address: string) => (await post("/sign-in/email", { email: newEmail(), password }, { "x-forwarded-for": address }, limited)).status;
    const statuses: number[] = [];
    for (let count = 0; count < 11; count++) statuses.push(await attempt(visitor));
    expect(statuses).toEqual([...Array(10).fill(401), 429]);
    expect(await db.rateLimit.findUnique({ where: { key: `${visitor}|/sign-in/email` } })).toMatchObject({ count: 10 });
    expect(await attempt("192.0.2.1")).toBe(401);
  });
});
