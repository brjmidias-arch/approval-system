// Importa o Asana para o BRJ OS (uma vez, na virada).
//   ASANA_TOKEN=xxx node scripts/brj-os/import-asana.mjs            (simulação: só mostra o que faria)
//   ASANA_TOKEN=xxx node scripts/brj-os/import-asana.mjs --gravar   (grava)
// Token: Asana → Configurações → Apps → Tokens de acesso pessoal.
// Importa: tarefas abertas + concluídas nos últimos 60 dias da esteira e dos projetos OP,
// e os leads abertos do CRM [LEADS]. Idempotente (asanaGid único): rodar de novo atualiza.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const TOKEN = process.env.ASANA_TOKEN;
if (!TOKEN) {
  console.error("Defina ASANA_TOKEN");
  process.exit(1);
}
const WRITE = process.argv.includes("--gravar");
const p = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });

const PROJECTS = [
  { gid: "1219929681733140", name: "ESTEIRA DE PRODUÇÃO | BRJ MÍDIAS", defaultType: null },
  { gid: "1213419259529557", name: "OP1 [ESTEIRA DE PRODUÇÃO | PRAZOS]", defaultType: null, onlyOpen: true },
  { gid: "1212308986093865", name: "OP2 - ANÁLISE / RELATÓRIO CLIENTES", defaultType: "CX" },
  { gid: "1213228470324516", name: "OP3 - ROTEIRIZAÇÃO DE CONTEÚDO", defaultType: "ROTEIRO" },
  { gid: "1211971193686354", name: "OP4 - TRÁFEGO", defaultType: "TRAFEGO" },
  { gid: "1211936686873637", name: "OP5 - GMN", defaultType: "GMN" },
  { gid: "1211971193686341", name: "OP6 - LANDING PAGE", defaultType: "LANDING_PAGE" },
  { gid: "1212074862944652", name: "ADM - Onboarding", defaultType: "ONBOARDING", onlyOpen: true },
  { gid: "1211971193686318", name: "ADM [BRUNO OFF FEED]", defaultType: "ADM", onlyOpen: true },
  { gid: "1211971193686334", name: "ADM [ADÃO OFF FEED]", defaultType: "ADM", onlyOpen: true },
];
const CRM = "1212155399241459";

const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const since = new Date(Date.now() - 60 * 86400000).toISOString();

async function asana(path) {
  const out = [];
  let url = `https://app.asana.com/api/1.0${path}`;
  while (url) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } });
    const j = await r.json();
    if (j.errors) throw new Error(JSON.stringify(j.errors));
    out.push(...(j.data ?? []));
    url = j.next_page?.uri ?? null;
  }
  return out;
}

const FIELDS = "name,notes,assignee.gid,due_on,start_on,completed,completed_at,created_at,memberships.section.name,memberships.project.gid,permalink_url,parent.gid";

const members = await p.teamMember.findMany();
const byAsana = Object.fromEntries(members.filter((m) => m.asanaGid).map((m) => [m.asanaGid, m.id]));
// Seção "CONCLUÍDOS - NATALIA" etc. → a entrega conta para essa pessoa (regra da fila de edição)
const sectionPerson = (section) => {
  const s = norm(section);
  for (const m of members) {
    const names = [m.nickname, m.name].filter(Boolean).map(norm);
    if (names.some((n) => n && s.includes(n))) return m.id;
  }
  if (s.includes("junior") || s.includes("adao")) return members.find((m) => norm(m.name).includes("junior"))?.id ?? null;
  return null;
};

const clients = await p.client.findMany();
const clientKeys = clients.map((c) => ({ id: c.id, keys: [c.name, c.code, ...(c.aliases ?? [])].filter(Boolean).map(norm).filter((k) => k.length >= 3) }));
function findClient(title) {
  const tags = [...title.matchAll(/\[([^\]]+)\]/g)].map((m) => norm(m[1]));
  const head = norm(title.split(/[|·-]/)[0]);
  const cands = [...tags, head, norm(title)];
  for (const cand of cands) {
    for (const c of clientKeys) if (c.keys.some((k) => cand === k || cand.startsWith(k + " ") || cand.includes(" " + k) || cand.includes(k))) return c.id;
  }
  return null;
}

function typeOf(title, section, def) {
  const t = norm(title + " " + (section ?? ""));
  if (title.includes("🎨") || /\b(arte|carrossel|post|estatico|banner|capa|destaque)\b/.test(t)) return "ARTE";
  if (/\b(reels?|video|vd|montagem|takes|corte|edicao)\b/.test(t)) return "VIDEO";
  if (/\b(roteir|copy|legenda|stories|calendario)\b/.test(t)) return "ROTEIRO";
  if (/\b(gmn|google|maps)\b/.test(t)) return "GMN";
  if (/\b(trafego|campanha|anuncio|criativo)\b/.test(t)) return "TRAFEGO";
  if (/\b(landing|lp|site)\b/.test(t)) return "LANDING_PAGE";
  return def ?? "OUTRO";
}

function cleanTitle(title) {
  return title.replace(/[🟣🛑🔵🟡🔴🟢⚪️🎨]/gu, "").replace(/\s{2,}/g, " ").trim();
}

let n = 0;
const sample = [];
for (const proj of PROJECTS) {
  const tasks = await asana(`/tasks?project=${proj.gid}&opt_fields=${FIELDS}&limit=100${proj.onlyOpen ? "&completed_since=now" : `&completed_since=${since}`}`);
  for (const t of tasks) {
    if (t.name.startsWith("[TAREFA MODELO]") || t.name.startsWith("SUBTAREFAS")) continue;
    const section = t.memberships?.find((m) => m.project?.gid === proj.gid)?.section?.name ?? "";
    const assigneeId = t.assignee?.gid ? byAsana[t.assignee.gid] ?? null : null;
    const done = !!t.completed;
    const completedById = done ? sectionPerson(section) ?? assigneeId : null;
    const status = done ? "CONCLUIDO" : /ajuste/i.test(t.name) ? "AJUSTE" : "A_FAZER";
    const data = {
      title: cleanTitle(t.name),
      description: [t.notes?.trim(), `Importado do Asana (${proj.name} · ${section})`, t.permalink_url].filter(Boolean).join("\n\n"),
      clientId: findClient(t.name),
      assigneeId: assigneeId ?? sectionPerson(section),
      type: typeOf(t.name, section, proj.defaultType),
      status,
      priority: t.name.includes("🛑") ? "URGENTE" : "NORMAL",
      dueDate: t.due_on ? new Date(t.due_on + "T00:00:00Z") : null,
      startDate: t.start_on ? new Date(t.start_on + "T00:00:00Z") : null,
      completedAt: t.completed_at ? new Date(t.completed_at) : null,
      completedById,
      source: "ASANA",
      links: t.permalink_url ? [{ label: "Asana", url: t.permalink_url }] : undefined,
      createdAt: new Date(t.created_at),
    };
    if (sample.length < 15) sample.push(`${data.status.padEnd(9)} ${data.type.padEnd(8)} ${data.clientId ? "cliente✓" : "sem cli."} ${data.title.slice(0, 70)}`);
    if (WRITE) await p.task.upsert({ where: { asanaGid: t.gid }, create: { ...data, asanaGid: t.gid }, update: data });
    n++;
  }
  console.log(`${proj.name}: ${tasks.length}`);
}

// CRM [LEADS] → Lead
const STAGE = [
  [/ganh|fechad|cliente/i, "GANHO"],
  [/perd|sem interesse|desist/i, "PERDIDO"],
  [/propost/i, "PROPOSTA"],
  [/reuni.*(feita|realiz)/i, "REUNIAO_FEITA"],
  [/reuni|call|agend/i, "REUNIAO_AGENDADA"],
  [/qualif/i, "QUALIFICADO"],
  [/contato|follow|abord/i, "CONTATO"],
];
const leads = await asana(`/tasks?project=${CRM}&opt_fields=${FIELDS}&limit=100&completed_since=${since}`);
let nl = 0;
for (const t of leads) {
  const section = t.memberships?.find((m) => m.project?.gid === CRM)?.section?.name ?? "";
  if (/script|modelo/i.test(section + t.name)) continue;
  const stage = STAGE.find(([re]) => re.test(section))?.[1] ?? "NOVO";
  const data = {
    name: cleanTitle(t.name),
    stage,
    channel: /renova/i.test(section + t.name) ? "RENOVACAO" : /indica/i.test(t.notes ?? "") ? "INDICACAO" : "OUTRO",
    notes: [t.notes?.trim(), `Asana: ${section}`].filter(Boolean).join("\n"),
    createdAt: new Date(t.created_at),
    ownerId: t.assignee?.gid ? byAsana[t.assignee.gid] ?? null : null,
  };
  if (WRITE) await p.lead.upsert({ where: { asanaGid: t.gid }, create: { ...data, asanaGid: t.gid }, update: { stage: data.stage, notes: data.notes } });
  nl++;
}

console.log("\nExemplos:\n" + sample.join("\n"));
console.log(`\n${WRITE ? "Gravado" : "Simulação"}: ${n} tarefas, ${nl} leads.${WRITE ? "" : " Rode com --gravar para importar."}`);
await p.$disconnect();
