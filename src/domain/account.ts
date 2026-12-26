export const MAX_NAME = 80;
/** The longest address that mail servers accept. */
export const MAX_EMAIL = 254;
export const PASSWORD_LENGTH = { min: 8, max: 128 };

/** A path to return to after logging in. Anything that could lead to another site is dropped. */
export function safeReturnPath(path: string | string[] | undefined | null) {
  if (typeof path !== "string" || !/^\/(?![/\\])[^\s\\]*$/.test(path)) return null;
  return path;
}

/** The folders of `src/app/[locale]/(app)`: pages for people who are logged in. A test compares them. */
export const appPages = ["account", "dashboard", "notifications", "people", "profile", "properties", "requests", "reviews", "tenders", "workers"];

/** The login page, with the way back to the page somebody asked for. Without one, they come to their home page. */
export function loginPath(back?: string | null) {
  const next = safeReturnPath(back);
  return next && next !== "/dashboard" ? `/login?next=${encodeURIComponent(next)}` : "/login";
}

/** Where `src/proxy.ts` writes the address of a page, because a page can't read its own. */
export const ADDRESS_HEADER = "x-page-address";
