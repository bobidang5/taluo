import "server-only";
import { PrismaClient } from "@prisma/client";

/**
 * Prisma singleton. Next's dev server re-evaluates modules on every hot
 * reload, which would otherwise exhaust the Postgres connection pool.
 */

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
