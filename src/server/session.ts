import { cache } from "react";
import type { Role } from "@prisma/client";
import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { redirect } from "@/i18n/navigation";
import type { Viewer } from "./access";
import { auth } from "./auth";

/** The signed-in person, or null. Read once per request, always from the database. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user.isActive || !session.user.role) return null;
  const { id, name, email, role } = session.user;
  return { id, name, email, role: role as Role };
});

/** For pages. Signed-out visitors go to the login page; other roles get "page not found". */
export async function requireViewer(...roles: Role[]): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) return redirect({ href: "/login", locale: await getLocale() });
  if (roles.length && !roles.includes(viewer.role)) notFound();
  return viewer;
}
