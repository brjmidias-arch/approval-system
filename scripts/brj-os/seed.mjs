// Dados iniciais do BRJ OS (equipe, funções, metas, contas, contas de anúncio, códigos dos clientes).
// Idempotente.  node scripts/brj-os/seed.mjs   (também roda pela rota /api/os/setup?step=seed)
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { seed } from "./core/seed.mjs";

const p = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
await seed(p);
await p.$disconnect();
