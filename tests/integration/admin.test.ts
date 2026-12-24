import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { auth } from "@/server/auth";
import { db } from "@/server/db";
import { testDatabaseUrl } from "./url";

const origin = "http://localhost:3000";
const password = "administrator-1";

/** Runs the script the way an operator does. */
function provision(env: Record<string, string>) {
  return new Promise<{ code: number; output: string }>((resolve) => {
    // An address where nothing answers: the script must not need the app to be running.
    const settings = { ...process.env, DATABASE_URL: testDatabaseUrl(), BETTER_AUTH_URL: "http://127.0.0.1:9", ADMIN_EMAIL: "", ADMIN_PASSWORD: password, ...env };
    execFile(process.execPath, ["prisma/provision-admin.mjs"], { env: settings }, (error, stdout, stderr) => resolve({ code: error ? 1 : 0, output: stdout + stderr }));
  });
}

const post = (path: string, body: object) =>
  auth.handler(new Request(`${origin}/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) }));

const logIn = (email: string, secret: string) => post("/sign-in/email", { email, password: secret });

test("an address with capitals and spaces becomes an administrator who can log in", async () => {
  const email = `Admin.${randomUUID()}@Example.test`;
  const { code, output } = await provision({ ADMIN_EMAIL: ` ${email} `, ADMIN_NAME: "Site admin" });
  expect(output).toContain(email.toLowerCase());
  expect(output).not.toContain(password);
  expect(code).toBe(0);
  expect(await db.user.findUnique({ where: { email: email.toLowerCase() } })).toMatchObject({ role: "SUPER_ADMIN", name: "Site admin", isActive: true });
  expect((await logIn(email, password)).status).toBe(200);
});

test("an account someone else registered is left alone until the operator confirms", async () => {
  const email = `${randomUUID()}@example.test`;
  const registered = await post("/sign-up/email", { name: "Someone", email, password: "someone-else-1", role: "TENANT" });
  const cookie = registered.headers.getSetCookie().map((item) => item.split(";")[0]).join("; ");

  const refused = await provision({ ADMIN_EMAIL: email });
  expect(refused.code).toBe(1);
  expect(refused.output).toContain("ADMIN_REPLACE=yes");
  expect(await db.user.findUnique({ where: { email } })).toMatchObject({ role: "TENANT", name: "Someone" });
  expect((await logIn(email, "someone-else-1")).status).toBe(200);

  expect((await provision({ ADMIN_EMAIL: email, ADMIN_REPLACE: "yes" })).code).toBe(0);
  expect(await db.user.findUnique({ where: { email } })).toMatchObject({ role: "SUPER_ADMIN" });
  // Whoever had the account before is out: neither the old password nor an open session works.
  expect((await logIn(email, "someone-else-1")).status).toBe(401);
  expect(await auth.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
  expect((await logIn(email, password)).status).toBe(200);
});

test.each([
  ["no address", { ADMIN_EMAIL: "" }, "ADMIN_EMAIL"],
  ["half an address", { ADMIN_EMAIL: "admin@" }, "ADMIN_EMAIL"],
  ["a short password", { ADMIN_EMAIL: `${randomUUID()}@example.test`, ADMIN_PASSWORD: "short" }, "ADMIN_PASSWORD"],
])("%s is refused with the setting to correct", async (_case, env, setting) => {
  const { code, output } = await provision(env);
  expect(code).toBe(1);
  expect(output).toContain(setting);
  expect(output).not.toContain("    at ");
  if (env.ADMIN_EMAIL) expect(await db.user.count({ where: { email: env.ADMIN_EMAIL } })).toBe(0);
});
