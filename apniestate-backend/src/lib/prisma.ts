import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

import { scopedClient } from "./tenant";

function databaseConfig() {
  if (!process.env.DATABASE_URL) throw new Error("Database configuration missing");
  const url = new URL(process.env.DATABASE_URL);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && process.env.NODE_ENV !== "production";
  // pg connection string parameters otherwise override the Pool SSL object.
  for (const key of Array.from(url.searchParams.keys())) {
    if (/^(ssl|uselibpqcompat)/i.test(key)) url.searchParams.delete(key);
  }
  const ca = process.env.DATABASE_CA_CERT?.replace(/\\n/g, "\n") || (/\.supabase\.(com|co)$/.test(url.hostname)
    ? require("node:fs").readFileSync(process.cwd() + "/scripts/supabase-ca.crt", "utf8") : undefined);
  return { connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: true, ...(ca && { ca }) } };
}

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient, pool: Pool };

const poolConfig = {
  ...databaseConfig(),
  max: process.env.VERCEL ? 3 : 5,
  min: 0,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 25000,
  keepAlive: true,
};

let base: PrismaClient;

if (process.env.NODE_ENV === "production") {
  const pool = new Pool(poolConfig);
  const adapter = new PrismaPg(pool);
  base = new PrismaClient({ adapter });
} else {
  if (!globalForPrisma.prisma) {
    globalForPrisma.pool = new Pool(poolConfig);
    const adapter = new PrismaPg(globalForPrisma.pool);
    globalForPrisma.prisma = new PrismaClient({ adapter });
  }
  base = globalForPrisma.prisma;
}

export const prisma = scopedClient(base);
