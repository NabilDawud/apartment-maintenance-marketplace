import { afterEach, expect, test, vi } from "vitest";
import { authRequest } from "@/components/auth/request";

afterEach(() => vi.unstubAllGlobals());

const answer = (status: number, body: object, headers = {}) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status, headers }));

test("who has to wait an hour reads that, not “a minute”", async () => {
  answer(429, {}, { "x-retry-after": "42" });
  expect(await authRequest("/sign-in/email", {})).toBe("TOO_MANY");
  answer(429, {}, { "x-retry-after": "3540" });
  expect(await authRequest("/request-password-reset", {})).toBe("TOO_MANY_HOUR");
});

test("an address that is not one, and a link that is used up, have their own texts", async () => {
  answer(400, { code: "VALIDATION_ERROR" });
  expect(await authRequest("/request-password-reset", {})).toBe("INVALID_EMAIL");
  answer(400, { code: "INVALID_TOKEN" });
  expect(await authRequest("/reset-password", {})).toBe("INVALID_TOKEN");
  for (const code of ["EMAIL_TAKEN", "TOO_MANY_LINKS"] as const) {
    answer(400, { code });
    expect(await authRequest("/send-new-email-link", {})).toBe(code);
  }
});
