/**
 * Creates an administrator. Nobody can register as one in the app.
 *
 *   ADMIN_EMAIL     the address to log in with
 *   ADMIN_PASSWORD  8 to 128 characters
 *   ADMIN_NAME      optional
 *   ADMIN_REPLACE   "yes" turns an account that already exists into the administrator
 *
 * Run it with `npm run db:provision-admin`, which also reads .env. The app does not have to be running.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";

const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? "";
const name = process.env.ADMIN_NAME?.trim() || "Administrator";

/** Returns what went wrong, or null. */
async function provision(db) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Set ADMIN_EMAIL to the full address the administrator logs in with.";
  if (password.length < 8 || password.length > 128) return "Set ADMIN_PASSWORD to a password of 8 to 128 characters.";

  const existing = await db.user.findUnique({ where: { email }, select: { id: true, name: true, role: true, createdAt: true } });
  if (existing && process.env.ADMIN_REPLACE !== "yes") {
    return [
      `${email} already has an account: "${existing.name}", ${existing.role ?? "no role"}, registered on ${existing.createdAt.toISOString().slice(0, 10)}.`,
      "Anyone can register an address, so this may be someone else. Nothing was changed.",
      "To turn this account into the administrator, run this again with ADMIN_REPLACE=yes. It then gets the new",
      "password, is logged out everywhere, and loses the pages of its old role.",
    ].join("\n");
  }

  const hash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const { id } = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { role: "SUPER_ADMIN", isActive: true } })
      : await tx.user.create({ data: { email, name, role: "SUPER_ADMIN" } });
    // From now on only the new password opens this account.
    await tx.session.deleteMany({ where: { userId: id } });
    await tx.account.deleteMany({ where: { userId: id } });
    // A link from before could move the account to another address.
    await tx.emailLink.deleteMany({ where: { userId: id } });
    await tx.account.create({ data: { userId: id, accountId: id, providerId: "credential", password: hash } });
  });
  console.log(`${email} is now an administrator.`);
  return null;
}

const db = new PrismaClient();
try {
  const problem = await provision(db);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  }
} finally {
  await db.$disconnect();
}
