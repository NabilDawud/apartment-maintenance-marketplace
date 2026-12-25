import { betterAuth, type BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError } from "better-auth/api";
import { MAX_NAME, PASSWORD_LENGTH } from "@/domain/account";
import { cleanName } from "@/domain/text";
import { db } from "./db";

/** What people can choose when they register. Administrators are created with `npm run db:provision-admin`. */
const openRoles = ["OWNER", "TENANT", "WORKER"];

// Vercel gives every preview addresses of its own. They are accepted too, so that people can log in there.
const previewAddresses = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].flatMap((host) => (host ? [`https://${host}`] : []));

const minute = 60;
const day = 24 * 60 * minute;

export const authOptions = {
  database: prismaAdapter(db, { provider: "postgresql" }),
  trustedOrigins: previewAddresses,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_LENGTH.min,
    maxPasswordLength: PASSWORD_LENGTH.max,
  },
  user: {
    additionalFields: {
      // `input: false` keeps these out of every endpoint. The role is set once, when the account is created.
      role: { type: "string", required: false, input: false, defaultValue: "TENANT" },
      isActive: { type: "boolean", required: true, input: false, defaultValue: true },
      locale: { type: "string", required: true, defaultValue: "ar" },
    },
  },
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
      "/sign-up/email": { window: 60 * minute, max: 20 },
      "/change-password": { window: minute, max: 5 },
    },
  },
} satisfies BetterAuthOptions;

export const auth = betterAuth(authOptions);
