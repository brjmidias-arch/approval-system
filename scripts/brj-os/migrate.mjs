// Aplica as migrações do BRJ OS (arquivos NNN_*.sql desta pasta), em ordem, uma vez cada.
// Só ADICIONAM tabelas/colunas (nenhum DROP).  Rodar:  node scripts/brj-os/migrate.mjs
// Usa DIRECT_URL (ou DATABASE_URL) do .env.
import "dotenv/config";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";

const here = dirname(fileURLToPath(import.meta.url));
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
const p = new PrismaClient({ datasources: { db: { url } } });

await p.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "_brj_os_migrations" (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())`);
// Bancos migrados pela primeira versão (antes desta tabela existir) já têm a 001.
const has001 = await p.$queryRawUnsafe(`SELECT to_regclass('public."TeamMember"')::text AS t`);
if (has001[0]?.t) await p.$executeRawUnsafe(`INSERT INTO "_brj_os_migrations"(name) VALUES ('001_brj_os.sql') ON CONFLICT DO NOTHING`);

const done = new Set((await p.$queryRawUnsafe(`SELECT name FROM "_brj_os_migrations"`)).map((r) => r.name));
const files = readdirSync(here).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort();
for (const f of files) {
  if (done.has(f)) {
    console.log(`= ${f} (já aplicada)`);
    continue;
  }
  const stmts = readFileSync(join(here, f), "utf8")
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
  await p.$transaction([...stmts.map((s) => p.$executeRawUnsafe(s)), p.$executeRawUnsafe(`INSERT INTO "_brj_os_migrations"(name) VALUES ('${f}')`)]);
  console.log(`+ ${f}: ${stmts.length} comandos`);
}
console.log("OK: banco do BRJ OS atualizado.");
await p.$disconnect();
