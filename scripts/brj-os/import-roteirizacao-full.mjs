// Migra o BRJ Operacional (rot_*) para o BRJ OS. Idempotente.
//   node scripts/brj-os/import-roteirizacao-full.mjs --dry   → simulação
//   node scripts/brj-os/import-roteirizacao-full.mjs         → importa
// (também roda pela rota /api/os/setup?step=rot-dry e ?step=rot)
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { importRoteirizacao } from "./core/importRoteirizacao.mjs";

const p = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
await importRoteirizacao(p, { dry: process.argv.includes("--dry") });
await p.$disconnect();
