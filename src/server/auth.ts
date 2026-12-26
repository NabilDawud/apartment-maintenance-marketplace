import { betterAuth, type BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { after } from "next/server";
import { MAX_NAME, PASSWORD_LENGTH } from "@/domain/account";
import { cleanName } from "@/domain/text";
import { db } from "./db";
import { emailLinks, endEmailLinks } from "./email-links";
import { canSendMail, sendResetLink } from "./mail";

/** What people can choose when they register. Administrators are created with `npm run db:provision-admin`. */
const openRoles = ["OWNER", "TENANT", "WORKER"];

// Vercel gives every preview addresses of its own. They are accepted too, so that people can log in there.
const previewAddresses = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].flatMap((host) => (host ? [`https://${host}`] : []));

const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

/** Nobody gets more mails than this in an hour, however many visitors ask for them. */
const MAX_RESET_MAILS = 3;

/**
 * Ends all links this person was sent: to a new password, and to another address. Somebody who takes their account
 * back with a new password must not lose it to a link that a stranger asked for before.
 */
const endLinks = (userId: string) => db.$transaction([endEmailLinks(db, userId), db.verification.deleteMany({ where: { value: userId } })]);

export const authOptions = {
  database: prismaAdapter(db, { provider: "postgresql" }),
  trustedOrigins: previewAddresses,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_LENGTH.min,
    maxPasswordLength: PASSWORD_LENGTH.max,
    resetPasswordTokenExpiresIn: hour,
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }: { user: { id: string } }) => {
      await endLinks(user.id);
      // The link came to the address of the account, so it is the right one.
      await db.user.update({ where: { id: user.id }, data: { emailVerified: true } });
    },
    ...(canSendMail() && {
      // The mail goes out after the answer. Otherwise the answer would take longer for an address that has an account.
      sendResetPassword: async ({ user, url, token }: { user: { email: string }; url: string; token: string }) => {
        const page = new URL(url).searchParams.get("callbackURL");
        after(() => sendResetLink(user.email, page?.startsWith("/en/") ? "en" : "ar", token));
      },
    }),
  },
  // Whoever can read the database cannot use the links.
  verification: { storeIdentifier: "hashed" },
  user: {
    additionalFields: {
      // `input: false` keeps these out of every endpoint. The role is set once, when the account is created.
      role: { type: "string", required: false, input: false, defaultValue: "TENANT" },
      isActive: { type: "boolean", required: true, input: false, defaultValue: true },
      locale: { type: "string", required: true, defaultValue: "ar" },
    },
  },
  plugins: canSendMail() ? [emailLinks] : [],
  // Names and languages change through our own form, which checks them.
  disabledPaths: ["/update-user"],
  databaseHooks: {
    user: {
      create: {
        before: async (user, context) => {
          const name = cleanName(String(user.name ?? ""));
          if (!name || name.length > MAX_NAME) throw new APIError("BAD_REQUEST", { code: "INVALID_NAME", message: "Invalid name" });
          const role = context?.body?.role;
          return {
            data: {
              name,
              image: null,
              role: openRoles.includes(role) ? role : "TENANT",
              locale: context?.body?.locale === "en" ? "en" : "ar",
            },
          };
        },
      },
    },
    account: {
      update: {
        // A new password chosen in the account. After a link, Better Auth gives only a number here, and calls `onPasswordReset`.
        after: async (account) => {
          if (account?.userId) await endLinks(account.userId);
        },
      },
    },
    verification: {
      create: {
        // Refusing here gives the same answer as an address without an account.
        before: async ({ value }) => (await db.verification.count({ where: { value, createdAt: { gt: new Date(Date.now() - hour * 1000) } } })) < MAX_RESET_MAILS,
      },
    },
    session: {
      create: {
        before: async (session, context) => {
          const user = (await context?.context.internalAdapter.findUserById(session.userId)) as { isActive?: boolean } | null | undefined;
          if (user?.isActive === false) throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is disabled" });
        },
      },
    },
  },
  session: { expiresIn: 30 * day, disableSessionRefresh: true },
  // On in production. Counted in the database, so the limit holds when several servers run.
  rateLimit: {
    storage: "database",
    window: minute,
    max: 100,
    customRules: {
      "/sign-in/email": { window: minute, max: 10 },
      "/sign-up/email": { window: hour, max: 20 },
      "/change-password": { window: minute, max: 5 },
      "/request-password-reset": { window: hour, max: 5 },
      "/reset-password": { window: minute, max: 10 },
      "/send-email-link": { window: minute, max: 5 },
      "/send-new-email-link": { window: minute, max: 5 },
      "/confirm-email": { window: minute, max: 10 },
    },
  },
} satisfies BetterAuthOptions;

export const auth = betterAuth(authOptions);

/** Whether a link to a new password can still be used. Asking does not use it up. */
export async function resetLinkWorks(token: string) {
  const { internalAdapter } = await auth.$context;
  const link = await internalAdapter.findVerificationValue(`reset-password:${token}`);
  return Boolean(link && link.expiresAt > new Date());
}
