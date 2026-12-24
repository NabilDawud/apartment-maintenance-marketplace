import type en from "@/messages/en.json";

export type AuthError = keyof (typeof en)["auth"]["errors"];

const known: AuthError[] = [
  "INVALID_EMAIL_OR_PASSWORD",
  "ACCOUNT_DISABLED",
  "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
  "INVALID_EMAIL",
  "PASSWORD_TOO_SHORT",
  "PASSWORD_TOO_LONG",
  "INVALID_NAME",
  "INVALID_PASSWORD",
];

/**
 * Talks to the login service over HTTP rather than through a server action, because its limit on
 * attempts only counts HTTP requests. Returns what went wrong, or null.
 */
export async function authRequest(path: "/sign-in/email" | "/sign-up/email" | "/change-password", body: object): Promise<AuthError | null> {
  let response: Response;
  try {
    response = await fetch(`/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return "OFFLINE";
  }
  if (response.ok) return null;
  if (response.status === 429) return "TOO_MANY";
  const { code } = (await response.json().catch(() => ({}))) as { code?: string };
  return known.find((item) => item === code) ?? "UNKNOWN";
}
