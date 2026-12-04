// Enriquece os clientes do BRJ OS com os dados do BRJ Operacional (rot_clientes):
// segmento (nicho), cidade e Instagram, para clientes já vinculados (Client.roteiroClienteId).
// Também vincula por nome quem ainda não está vinculado.  node scripts/brj-os/import-roteirizacao.mjs
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";

const url = process.env.ROTEIRIZACAO_SUPABASE_URL;
const key = process.env.ROTEIRIZACAO_SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("ROTEIRIZACAO_SUPABASE_URL/KEY não configurados");
const rot = createClient(url, key, { auth: { persistSession: false } });
const p = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const { data: rc, error } = await rot.from("rot_clientes").select("*");
if (error) throw error;
const clients = await p.client.findMany();
let n = 0;
for (const r of rc ?? []) {
  const c = clients.find((x) => x.roteiroClienteId === r.id) ?? clients.find((x) => norm(x.name) === norm(r.nome));
  if (!c) {
    console.log("sem par no sistema:", r.nome);
    continue;
  }
  const ig = r.instagram_url ? "@" + String(r.instagram_url).replace(/\/+$/, "").split("/").pop() : null;
  await p.client.update({
    where: { id: c.id },
    data: {
      roteiroClienteId: c.roteiroClienteId ?? r.id,
      segment: c.segment ?? r.nicho ?? null,
      city: c.city ?? r.cidade ?? null,
      instagram: c.instagram ?? ig,
      services: c.services?.length ? c.services : ["SOCIAL_MEDIA"],
    },
  });
  n++;
}
console.log(`OK: ${n} clientes atualizados a partir do BRJ Operacional.`);
await p.$disconnect();
