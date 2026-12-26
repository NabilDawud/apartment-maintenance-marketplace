import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { ADDRESS_HEADER, appPages, loginPath } from "./domain/account";
import { routing } from "./i18n/routing";

const chooseLanguage = createMiddleware(routing);
const appPage = new RegExp(`^/(ar|en)(/(?:${appPages.join("|")})(?:/.*)?)$`);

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
    const locale = routing.locales.find((language) => language === nextUrl.pathname.split("/")[1]) ?? routing.defaultLocale;
    return NextResponse.redirect(new URL(`/${locale}/not-found`, request.url));
  }

  // Signed-out visitors go to the login page, and from there back to the page they asked for.
  // This only looks for a cookie. Every page and action checks the session itself.
  // `requireViewer` does the same as here when the login behind the cookie has ended.
  const app = appPage.exec(nextUrl.pathname);
  const address = app && app[2] + nextUrl.search;
  if (app && !getSessionCookie(request)) return NextResponse.redirect(new URL(`/${app[1]}${loginPath(address)}`, request.url));
  // next-intl passes these headers on to the page. An endless address is left out: servers refuse such headers.
  if (address && address.length < 2000) request.headers.set(ADDRESS_HEADER, address);
  else request.headers.delete(ADDRESS_HEADER);
  return chooseLanguage(request);
}

export const config = {
  // Everything except the API, Next.js files and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
