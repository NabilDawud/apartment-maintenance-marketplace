import { beforeEach, expect, test, vi } from "vitest";
import { getViewer } from "@/server/session";

const state = vi.hoisted(() => ({ cookie: "", loginLoaded: false, isActive: true }));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: state.cookie }) }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
// Without its settings, loading the real module fails. That is the case on a preview that has no database.
vi.mock("@/server/auth", () => {
  state.loginLoaded = true;
  const user = { id: "u1", name: "Mona", email: "mona@example.test", role: "OWNER" };
  return { auth: { api: { getSession: async () => ({ session: { id: "s1" }, user: { ...user, isActive: state.isActive } }) } } };
});

beforeEach(() => {
  state.isActive = true;
});

test("a visitor who is not logged in needs neither the login settings nor the database", async () => {
  state.cookie = "NEXT_LOCALE=ar";
  expect(await getViewer()).toBeNull();
  expect(state.loginLoaded).toBe(false);
});

test.each(["better-auth.session_token", "__Secure-better-auth.session_token"])("the cookie %s is checked", async (name) => {
  state.cookie = `NEXT_LOCALE=ar; ${name}=abc.def`;
  expect(await getViewer()).toEqual({ id: "u1", name: "Mona", email: "mona@example.test", role: "OWNER" });
  state.isActive = false;
  expect(await getViewer()).toBeNull();
});
