// Cria as tabelas e colunas do BRJ OS no banco do Sistema de Aprovação.
// Só ADICIONA (nenhum DROP). Rodar uma vez:  node scripts/brj-os/migrate.mjs
// Usa DIRECT_URL (ou DATABASE_URL) do .env.
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PrismaClient } from "@prisma/client";

const here = dirname(fileURLToPath(import.meta.url));
const sql = readFileSync(join(here, "001_brj_os.sql"), "utf8");
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
const p = new PrismaClient({ datasources: { db: { url } } });

const done = await p.$queryRawUnsafe(`SELECT to_regclass('public."TeamMember"')::text AS t`);
if (done[0]?.t) {
  console.log("BRJ OS já migrado (tabela TeamMember existe). Nada a fazer.");
  process.exit(0);
}
const stmts = sql
  .split(/;\s*\n/)
  .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
  .filter(Boolean);
console.log(`${stmts.length} comandos…`);
await p.$transaction(stmts.map((s) => p.$executeRawUnsafe(s)));
console.log("OK: BRJ OS migrado.");
await p.$disconnect();
