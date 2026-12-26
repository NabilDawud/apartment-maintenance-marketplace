import { createHash, randomBytes } from "node:crypto";
import { APIError, createAuthEndpoint, sensitiveSessionMiddleware } from "better-auth/api";
import { after } from "next/server";
import * as z from "zod";
import { MAX_EMAIL } from "@/domain/account";
import type { Tx } from "./access";
import { db, isUniqueError } from "./db";
import { sendAddressChanged, sendConfirmLink } from "./mail";

const DAY = 24 * 60 * 60 * 1000;

/** So many links a person can ask for in a day, and so many can go to one address, whoever asks. */
const MAX_LINKS = 5;

// Whoever can read the database cannot use the links.
const idOf = (token: string) => createHash("sha256").update(token).digest("hex");

const refuse = (code: string) => new APIError("BAD_REQUEST", { code, message: code });

const working = () => ({ endedAt: null, createdAt: { gt: new Date(Date.now() - DAY) } });

/** Ends all links to an address that this person was sent. */
export const endEmailLinks = (tx: Tx, userId: string) => tx.emailLink.updateMany({ where: { userId, endedAt: null }, data: { endedAt: new Date() } });

/** One change at a time for each person, so that the limit and "only the newest link" also hold for presses at the same moment. */
const lockPerson = (tx: Tx, userId: string) => tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

/** Saves a new link and ends the one before. Returns what goes into the mail. */
async function newLink(userId: string, email: string) {
  const token = randomBytes(32).toString("base64url");
  // Those of everybody, so that no old addresses stay behind.
  await db.emailLink.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - DAY) } } });
  await db.$transaction(async (tx) => {
    await lockPerson(tx, userId);
    const [mine, there] = await Promise.all([tx.emailLink.count({ where: { userId } }), tx.emailLink.count({ where: { email } })]);
    if (mine >= MAX_LINKS || there >= MAX_LINKS) throw refuse("TOO_MANY_LINKS");
    await endEmailLinks(tx, userId);
    await tx.emailLink.create({ data: { id: idOf(token), userId, email } });
  });
  return token;
}

/** The address a link is for, or null when it no longer works. Asking does not use it up. */
export async function addressOf(token: string) {
  const link = await db.emailLink.findFirst({ where: { id: idOf(token), ...working(), user: { isActive: true } }, select: { email: true } });
  return link?.email ?? null;
}

/** The address of the account, and the one that a link is on its way to. */
export async function emailOf(userId: string) {
  const { email, emailVerified, emailLinks } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { email: true, emailVerified: true, emailLinks: { where: working(), select: { email: true } } },
  });
  return { email, isConfirmed: emailVerified, sentTo: emailLinks[0]?.email ?? null };
}

/** Uses a link up. From then on the account has this address. Returns the address before, when that was another one. */
async function useLink(token: string) {
  try {
    return await db.$transaction(async (tx) => {
      const id = idOf(token);
      const owner = await tx.emailLink.findUnique({ where: { id }, select: { userId: true } });
      if (owner) await lockPerson(tx, owner.userId);
      // Read again after waiting: the link may have been used or replaced in the meantime.
      const link = await tx.emailLink.findFirst({ where: { id, ...working(), user: { isActive: true } }, select: { email: true, user: { select: { id: true, email: true } } } });
      if (!link) throw refuse("INVALID_TOKEN");
      const { email, user } = link;
      await endEmailLinks(tx, user.id);
      await tx.user.update({ where: { id: user.id }, data: { email, emailVerified: true } });
      if (user.email === email) return null;
      // Links to a new password that went to the address before.
      await tx.verification.deleteMany({ where: { value: user.id } });
      return user.email;
    });
  } catch (error) {
    if (isUniqueError(error)) throw refuse("EMAIL_TAKEN");
    throw error;
  }
}

const locale = z.enum(["ar", "en"]);

/**
 * Confirming and changing the address of an account. Part of the login service, because its limit on attempts only
 * counts requests to its own addresses, and the password can be tried here.
 */
export const emailLinks = {
  id: "email-links",
  endpoints: {
    confirmOwnEmail: createAuthEndpoint("/send-email-link", { method: "POST", body: z.object({ locale }), use: [sensitiveSessionMiddleware] }, async (ctx) => {
      const { id, email } = ctx.context.session.user;
      const token = await newLink(id, email);
      after(() => sendConfirmLink(email, ctx.body.locale, token));
      return ctx.json({ status: true });
    }),
    changeOwnEmail: createAuthEndpoint(
      "/send-new-email-link",
      { method: "POST", body: z.object({ email: z.email().max(MAX_EMAIL), currentPassword: z.string(), locale }), use: [sensitiveSessionMiddleware] },
      async (ctx) => {
        const { user } = ctx.context.session;
        const email = ctx.body.email.toLowerCase();
        const account = await ctx.context.internalAdapter.findCredentialAccount(user.id);
        if (!account?.password || !(await ctx.context.password.verify({ hash: account.password, password: ctx.body.currentPassword }))) throw refuse("INVALID_PASSWORD");
        // Registering tells the same about an address.
        if (await db.user.count({ where: { email, id: { not: user.id } } })) throw refuse("EMAIL_TAKEN");
        const token = await newLink(user.id, email);
        after(() => sendConfirmLink(email, ctx.body.locale, token));
        return ctx.json({ status: true });
      },
    ),
    // Without a login: the mail may be opened on another device.
    confirmEmail: createAuthEndpoint("/confirm-email", { method: "POST", body: z.object({ token: z.string().max(100), locale }) }, async (ctx) => {
      const before = await useLink(ctx.body.token);
      if (before) after(() => sendAddressChanged(before, ctx.body.locale));
      return ctx.json({ status: true });
    }),
  },
};
