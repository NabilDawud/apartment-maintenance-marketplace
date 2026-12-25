import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient({ log: ["error"] });

// Hot reloading re-runs this module; keep one connection pool.
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/** The database refused a second row where only one may exist. */
export function isUniqueError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
