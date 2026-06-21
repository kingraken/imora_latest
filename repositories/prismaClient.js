import { PrismaClient } from "@prisma/client";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL kerak. Online PostgreSQL connection stringni .env faylga qo‘ying.");
}

export const prisma = globalThis.__buildAiPrisma || new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__buildAiPrisma = prisma;
}
