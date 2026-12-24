import { MAX_NAME } from "@/domain/account";
import { DomainError } from "@/domain/errors";
import type { Viewer } from "@/server/access";
import { db } from "@/server/db";

export async function renameAccount(viewer: Viewer, name: string) {
  if (!name || name.length > MAX_NAME) throw new DomainError("TOO_LONG", "name", String(MAX_NAME));
  await db.user.update({ where: { id: viewer.id }, data: { name } });
}
