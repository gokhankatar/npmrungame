import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/client.js";

export * from "./generated/client.js";

export function prismaOptions(databaseUrl: string) {
  return { adapter: new PrismaPg({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5_000 }) };
}

/** Nest dışındaki betikler (veri kopyalama) için */
export function createPrisma(databaseUrl: string) {
  return new PrismaClient(prismaOptions(databaseUrl));
}
export { secretBox, type SecretBox } from "./secret-box.js";
export { hashPassword, verifyPassword, firebaseHash, type FirebaseScrypt } from "./password.js";
