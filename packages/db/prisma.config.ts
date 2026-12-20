import { defineConfig } from "prisma/config";

// DATABASE_URL yoksa yalnızca `generate` çalışır; migrate açık hata verir
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
