import { cache } from "react";
import type { Role } from "@prisma/client";
import { getSessionCookie } from "better-auth/cookies";
import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ADDRESS_HEADER, loginPath } from "@/domain/account";
import { redirect } from "@/i18n/navigation";
import type { Viewer } from "./access";

/** The signed-in person and the id of their login, or null. Read once per request, always from the database. */
export const getLogin = cache(async (): Promise<{ id: string; viewer: Viewer } | null> => {
  const visitor = await headers();
  // Without a login cookie there is nobody to look up. So public pages open even where there is no database
  // or login secret, such as a preview on Vercel. That is also why the login code is loaded only here.
  if (!getSessionCookie(visitor)) return null;
  const { auth } = await import("./auth");
  const session = await auth.api.getSession({ headers: visitor });
  if (!session?.user.isActive || !session.user.role) return null;
  const { id, name, email, role } = session.user;
  return { id: session.session.id, viewer: { id, name, email, role: role as Role } };
});

export const getViewer = async () => (await getLogin())?.viewer ?? null;

/** For pages. Signed-out visitors go to the login page, and from there back to this page; other roles get "page not found". */
export async function requireViewer(...roles: Role[]): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) return redirect({ href: loginPath((await headers()).get(ADDRESS_HEADER)), locale: await getLocale() });
  if (roles.length && !roles.includes(viewer.role)) notFound();
  return viewer;
}
