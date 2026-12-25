import { getSessionCookie } from "better-auth/cookies";
import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";

const chooseLanguage = createMiddleware(routing);
const appPages = /^\/(ar|en)(\/(?:dashboard|requests|tenders|properties|workers|reviews|profile|notifications|account)(?:\/.*)?)$/;

export default function proxy(request: NextRequest) {
  // Signed-out visitors go to the login page, and from there back to the page they asked for.
  // This only looks for a cookie. Every page and action checks the session itself.
  const app = appPages.exec(request.nextUrl.pathname);
  if (app && !getSessionCookie(request)) {
    const login = request.nextUrl.clone();
    login.pathname = `/${app[1]}/login`;
    login.search = app[2] === "/dashboard" ? "" : `?next=${encodeURIComponent(app[2] + request.nextUrl.search)}`;
    return NextResponse.redirect(login);
  }
  return chooseLanguage(request);
}

export const config = {
  // Everything except the API, Next.js files and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
