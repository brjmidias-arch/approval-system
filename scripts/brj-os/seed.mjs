// Dados iniciais do BRJ OS: equipe, funções, metas, contas financeiras, contas de anúncio
// e códigos/apelidos dos clientes que já existem no Sistema de Aprovação.
// Idempotente: pode rodar mais de uma vez.  node scripts/brj-os/seed.mjs
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const p = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// ---------- Equipe (Manual de Processos + memória da operação) ----------
const TEAM = [
  { key: "bruno", name: "Bruno Santos", nickname: "Bruno", role: "Direção", roles: ["Direção", "Gestor(a) de Operações", "Comercial", "Copy / Roteiro", "Financeiro / ADM"], color: "#a78bfa", asanaGid: "1211936214556633", email: "brjmidias@gmail.com", hours: 40 },
  // dez/2026: a produção é só Bruno e Júnior; o Júnior cuida de todo o operacional
  { key: "junior", name: "Adão Alves Dias Júnior", nickname: "Júnior", role: "Editor(a) de Vídeo", roles: ["Editor(a) de Vídeo", "Designer", "Agendamento", "Especialista GMN", "Copy / Roteiro"], color: "#38bdf8", asanaGid: "1211936222608251", email: "juniordias.brj@gmail.com", hours: 40 },
  // saíram da BRJ: ficam no histórico (entregas antigas), sem receber tarefas
  { key: "nati", name: "Natalia", nickname: "Nati", role: "Designer", roles: ["Designer"], color: "#f472b6", hours: 0, active: false },
  { key: "gabis", name: "Gabriela Santos", nickname: "Gabriela Santos", role: "Editor(a) de Vídeo", roles: ["Editor(a) de Vídeo"], color: "#34d399", hours: 0, active: false },
  { key: "gabic", name: "Gabriela Campos", nickname: "Gabriela Campos", role: "Designer", roles: ["Designer"], color: "#fbbf24", hours: 0, active: false },
  { key: "giulia", name: "Giulia", nickname: "Giulia", role: "Gestor(a) de Tráfego", roles: ["Gestor(a) de Tráfego"], color: "#fb923c", hours: 20 },
  { key: "camila", name: "Camila", nickname: "Camila", role: "Gestor(a) de Tráfego", roles: ["Gestor(a) de Tráfego"], color: "#e879f9", hours: 20 },
];

// Função do manual → pessoa (Bruno confirma/ajusta em Configurações → Funções)
const FUNCTION_OWNER = {
  "Direção": "bruno",
  "Gestor(a) de Operações": "bruno",
  "Comercial": "bruno",
  "Copy / Roteiro": "bruno",
  "Financeiro / ADM": "bruno",
  "Editor(a) de Vídeo": "junior",
  "Designer": "junior",
  "Agendamento": "junior",
  "Gestor(a) de Tráfego": "giulia",
  "Especialista GMN": "junior",
  "Web / Landing Page": "bruno",
};

// Meta citada pelo Bruno: Júnior 100 vídeos e 5 roteiros por mês
const GOALS = [
  { key: "junior", type: "VIDEO", target: 100 },
  { key: "junior", type: "ROTEIRO", target: 5 },
];

const FIN_ACCOUNTS = [
  { name: "InfinitePay", type: "CAIXA" },
  { name: "Asaas", type: "CAIXA" },
  { name: "Nubank (reserva)", type: "RESERVA" },
];

// Contas de anúncio acessíveis pelo Meta (dez/2026). match = trecho do nome do cliente no sistema.
const AD_ACCOUNTS = [
  { id: "1237677410899694", name: "BRJ Mídias", agency: true },
  { id: "2541480059602654", name: "CA1 - Oral Costa Doce", match: "oral costa doce", payment: "PIX" },
  { id: "934391684912496", name: "Primeira Conta (Prof. Tatiane Fão)", match: "tatiane" },
  { id: "2914038368748866", name: "ANDREI ZUCOLOTTO", match: "andrei" },
  { id: "1576122930326175", name: "Géssika Estética", match: "gessika" },
  { id: "1225402162400067", name: "Estética Géssika Lopes", match: "gessika" },
  { id: "937937415485104", name: "BRJ - Paula Marinho ADV", match: "paula" },
  { id: "6418783844807497", name: "ANDRESSA LOBATO AL", match: "andressa" },
  { id: "1184903336711317", name: "Viviane Crisel", match: "viviane" },
  { id: "1818729002021749", name: "Priscila Lisboa", match: "priscila" },
  { id: "2156727331489995", name: "Sagrado Destino Viagens", match: "sagrado destino" },
  { id: "2167041927105686", name: "BKJ | Carla Advogada", match: "carla" },
  { id: "2016912139126626", name: "Fabrica Cuias", match: "cuias" },
  { id: "2112842792793118", name: "Edneia Haweroth", match: "edneia" },
  { id: "406746288770914", name: "CA - Oral Brasil sls", match: "oral brasil" },
  { id: "627539437276127", name: "Conta 627539437276127" },
  { id: "502848482218704", name: "Conta 502848482218704" },
];

// Códigos usados nos títulos das tarefas do Asana → cliente
const CLIENT_CODES = [
  { match: "mazah", code: "MZH", aliases: ["Mazah", "Loja Mazah", "Cuias Mazah"], services: ["SOCIAL_MEDIA"] },
  { match: "oral costa doce", code: "OCD", aliases: ["Oral Costa Doce", "OCD"], services: ["SOCIAL_MEDIA", "TRAFEGO", "GMN"] },
  { match: "andrei", code: "AND", aliases: ["Andrei", "Andrei Zucolotto"], services: ["SOCIAL_MEDIA", "GMN"] },
  { match: "mariah", code: "MAR", aliases: ["Mariah", "Mariah Festas", "Katiuce"], services: ["SOCIAL_MEDIA"] },
  { match: "ritter", code: "RIT", aliases: ["Ritter", "Supermercado Ritter"], services: ["SOCIAL_MEDIA"] },
  { match: "otimize", code: "OTM", aliases: ["Otimize", "Clínica Otimize"], services: ["SOCIAL_MEDIA"] },
  { match: "coimbra", code: "COI", aliases: ["Coimbra", "Coimbra Hotel"], services: ["SOCIAL_MEDIA"] },
  { match: "fiscall", code: "FSC", aliases: ["FiscALL", "Fiscall", "Mesa Tributária"], services: ["SOCIAL_MEDIA"] },
  { match: "gessika", code: "GSK", aliases: ["Géssika", "Gessika", "Géssika Lopes"], services: ["SOCIAL_MEDIA", "TRAFEGO"] },
  { match: "serafim", code: "SRF", aliases: ["Serafim", "Julia Natale", "Hands On"], services: ["SOCIAL_MEDIA"] },
  { match: "anamelia", code: "ANA", aliases: ["Anamélia", "Anamelia", "Dra. Anamelia"], services: ["SOCIAL_MEDIA"] },
  { match: "teu destino", code: "TDV", aliases: ["Teu Destino"], services: ["SOCIAL_MEDIA"] },
  { match: "unna", code: "UNA", aliases: ["UNNA", "Clínica UNNA"], services: ["SOCIAL_MEDIA"] },
  { match: "juliana", code: "JUA", aliases: ["Juliana Amancio", "Juliana A"], services: ["SOCIAL_MEDIA"] },
  { match: "escola do ser", code: "EDS", aliases: ["Escola do SER", "EDS"], services: ["GMN"] },
  { match: "ns advocacia", code: "NSA", aliases: ["NS Advocacia"], services: ["SOCIAL_MEDIA", "GMN"] },
  { match: "vanessa", code: "VAN", aliases: ["Vanessa Morasco"], services: ["GMN"] },
  { match: "romano", code: "ROM", aliases: ["Clínica Romano"], services: ["SOCIAL_MEDIA"] },
  { match: "tatiane", code: "TAT", aliases: ["Prof. Tati", "Professora Tatiane"], services: ["TRAFEGO"] },
];

const ids = {};
for (const t of TEAM) {
  const existing = await p.teamMember.findFirst({ where: { OR: [{ asanaGid: t.asanaGid ?? "-" }, { name: t.name }] } });
  const data = { name: t.name, nickname: t.nickname, role: t.role, roles: t.roles, color: t.color, asanaGid: t.asanaGid ?? null, email: t.email ?? null, weeklyCapacityHours: t.hours, active: t.active ?? true };
  const m = existing ? await p.teamMember.update({ where: { id: existing.id }, data }) : await p.teamMember.create({ data });
  ids[t.key] = m.id;
}
console.log("equipe:", Object.keys(ids).length);

for (const [funcao, key] of Object.entries(FUNCTION_OWNER)) {
  await p.functionAssignment.upsert({ where: { funcao }, create: { funcao, teamMemberId: ids[key] }, update: {} });
}
// Quem saiu: funções e tarefas abertas passam para o Júnior; o login delas para de funcionar (pessoa inativa).
const gone = TEAM.filter((t) => t.active === false).map((t) => ids[t.key]);
if (gone.length) {
  const fa = await p.functionAssignment.updateMany({ where: { teamMemberId: { in: gone } }, data: { teamMemberId: ids.junior } });
  const tk = await p.task.updateMany({ where: { assigneeId: { in: gone }, status: { not: "CONCLUIDO" } }, data: { assigneeId: ids.junior } });
  await p.memberGoal.deleteMany({ where: { teamMemberId: { in: gone } } });
  console.log(`saíram da equipe: ${fa.count} função(ões) e ${tk.count} tarefa(s) aberta(s) passaram para o Júnior`);
}
for (const g of GOALS) {
  await p.memberGoal.upsert({ where: { teamMemberId_type: { teamMemberId: ids[g.key], type: g.type } }, create: { teamMemberId: ids[g.key], type: g.type, monthlyTarget: g.target }, update: {} });
}
for (const a of FIN_ACCOUNTS) await p.finAccount.upsert({ where: { name: a.name }, create: a, update: {} });

const clients = await p.client.findMany();
const findClient = (m) => clients.find((c) => norm(c.name).includes(m));
let linkedCodes = 0;
for (const cc of CLIENT_CODES) {
  const c = findClient(cc.match);
  if (!c) continue;
  await p.client.update({
    where: { id: c.id },
    data: { code: c.code ?? cc.code, aliases: c.aliases?.length ? c.aliases : cc.aliases, services: c.services?.length ? c.services : cc.services },
  });
  linkedCodes++;
}
console.log("clientes com código:", linkedCodes, "de", clients.length);

let linkedAcc = 0;
for (const a of AD_ACCOUNTS) {
  const c = a.match ? findClient(a.match) : null;
  await p.adAccount.upsert({
    where: { id: a.id },
    create: { id: a.id, name: a.name, isAgency: !!a.agency, clientId: c?.id ?? null, paymentType: a.payment ?? null },
    update: { name: a.name },
  });
  if (c) linkedAcc++;
}
console.log("contas de anúncio:", AD_ACCOUNTS.length, "· vinculadas a cliente:", linkedAcc);

// Saldo PIX de referência informado em 23/11/2026 (Oral Costa Doce)
await p.adAccount.updateMany({ where: { id: "2541480059602654", balanceRef: null }, data: { balanceRef: 167.39, balanceRefAt: new Date("2026-11-23T03:00:00Z") } });

await p.$disconnect();
console.log("OK: seed do BRJ OS concluído.");
