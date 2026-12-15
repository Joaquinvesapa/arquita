import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "./generated/prisma/client.ts";

export * from "./generated/prisma/client.ts";

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

// One client per process, reused across hot reloads in development.
declare global {
  // oxlint-disable-next-line no-var -- global augmentation requires var
  var arquitaPrisma: PrismaClient | undefined;
}

function getPrisma(): PrismaClient {
  globalThis.arquitaPrisma ??= createPrismaClient();
  return globalThis.arquitaPrisma;
}

/**
 * Lazily-created Prisma client. Importing this module never touches the
 * environment or the database, so `next build` and tooling can import it
 * without DATABASE_URL; the first query creates the client (and fails fast
 * with a clear error if DATABASE_URL is missing).
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const client = getPrisma();
    const value: unknown = Reflect.get(client, property);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
