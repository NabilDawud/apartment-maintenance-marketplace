import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const chooseLanguage = createMiddleware(routing);
const appPages = /^\/(ar|en)(\/(?:dashboard|requests|tenders|properties|workers|reviews|profile|notifications|account)(?:\/.*)?)$/;

/** A null character, which the database refuses, or a percent sign without a character behind it. No page has such an address. */
function isBroken({ pathname, search }: URL) {
  try {
    return decodeURIComponent(pathname).includes("\0") || search.includes("%00");
  } catch {
    return true;
  }
}

export default function proxy(request: NextRequest) {
  const { nextUrl } = request;
  if (isBroken(nextUrl)) {
    // Not a rewrite: Next.js decodes the original address again before it shows a page.
    const locale = routing.locales.find((language) => nextUrl.pathname.startsWith(`/${language}/`)) ?? routing.defaultLocale;
    return NextResponse.redirect(new URL(`/${locale}/not-found`, request.url));
  }

  // Signed-out visitors go to the login page, and from there back to the page they asked for.
  // This only looks for a cookie. Every page and action checks the session itself.
  const app = appPages.exec(nextUrl.pathname);
  if (app && !getSessionCookie(request)) {
    const login = nextUrl.clone();
    login.pathname = `/${app[1]}/login`;
    login.search = app[2] === "/dashboard" ? "" : `?next=${encodeURIComponent(app[2] + nextUrl.search)}`;
    return NextResponse.redirect(login);
  }
  return chooseLanguage(request);
}

export const config = {
  // Everything except the API, Next.js files and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
