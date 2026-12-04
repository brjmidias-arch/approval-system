import { prisma } from "@/lib/prisma";
import { PROCESSO_BY_ID } from "./processos";
import { typeFromFuncao } from "./constants";
import { functionMap } from "./onboarding";
import { addDays, dayUTC, monthKey, monthLabel, shiftMonth, todayKey } from "./format";

type Plan = { key: string; processId: string; clientId: string | null; title: string; due: Date; start?: Date };

function dateIn(month: string, day: number): Date {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1, Math.min(day, last)));
}

function mondayOf(d: Date): Date {
  const r = new Date(d);
  const w = r.getUTCDay();
  r.setUTCDate(r.getUTCDate() - ((w + 6) % 7));
  return r;
}

/**
 * Tarefas recorrentes da rotina (aba Rotina do Manual). Idempotente: cada tarefa tem uma recurKey,
 * então rodar 2x ao dia não duplica nada.
 */
export async function generateRecurring(now = new Date()): Promise<number> {
  const today = dayUTC(todayKey(now));
  const month = monthKey(now);
  const next = shiftMonth(month, 1);
  const monday = mondayOf(today);
  const friday = addDays(monday, 4);
  const wk = monday.toISOString().slice(0, 10);

  const clients = await prisma.client.findMany({
    where: { status: { in: ["ATIVO", "ONBOARDING"] } },
    include: { contracts: { where: { status: "ATIVO" } } },
  });

  const plans: Plan[] = [];
  for (const c of clients) {
    const tag = "";
    const s = c.services;
    if (s.includes("SOCIAL_MEDIA") && c.status === "ATIVO") {
      plans.push({ key: `P06:${c.id}:${next}`, processId: "P06", clientId: c.id, title: `${tag}Roteirização de ${monthLabel(next)}`, due: dateIn(month, 15), start: dateIn(month, 1) });
      plans.push({ key: `P07:${c.id}:${next}`, processId: "P07", clientId: c.id, title: `${tag}Aprovação do roteiro de ${monthLabel(next)}`, due: dateIn(month, 20), start: dateIn(month, 15) });
      const m = Number(month.slice(5, 7));
      if ([3, 6, 9, 12].includes(m)) {
        const q = Math.floor((m % 12) / 3) + 1;
        const y = m === 12 ? Number(month.slice(0, 4)) + 1 : Number(month.slice(0, 4));
        plans.push({ key: `P24:${c.id}:${y}Q${q}`, processId: "P24", clientId: c.id, title: `${tag}Estratégia do ${q}º trimestre de ${y}`, due: dateIn(month, 28), start: dateIn(month, 1) });
      }
    }
    if (s.includes("GMN") && c.status === "ATIVO") {
      plans.push({ key: `P17:${c.id}:${month}`, processId: "P17", clientId: c.id, title: `${tag}GMN de ${monthLabel(month)}: métricas, posts e relatório`, due: dateIn(month, 7), start: dateIn(month, 1) });
    }
    if (s.includes("TRAFEGO") && c.status === "ATIVO") {
      plans.push({ key: `P15:${c.id}:${wk}`, processId: "P15", clientId: c.id, title: `${tag}Otimização + relatório semanal de tráfego`, due: friday, start: monday });
    }
    if (c.status === "ATIVO") {
      // Check-in semanal Pant no dia fixo do cliente (inclui a análise semanal de números).
      const wd = Math.min(5, Math.max(1, c.checkinWeekday ?? 1));
      plans.push({ key: `CS02:${c.id}:${wk}`, processId: "CS02", clientId: c.id, title: `${tag}Check-in semanal`, due: addDays(monday, wd - 1), start: monday });
    }
    for (const ct of c.contracts) {
      const end = new Date(ct.startDate);
      end.setUTCMonth(end.getUTCMonth() + ct.months);
      const daysLeft = Math.round((end.getTime() - today.getTime()) / 86400000);
      if (daysLeft <= 60 && daysLeft >= -15) {
        plans.push({ key: `P21:${ct.id}`, processId: "P21", clientId: c.id, title: `${tag}Renovação de contrato (vence ${end.toISOString().slice(8, 10)}/${end.toISOString().slice(5, 7)})`, due: addDays(end, -45) < today ? today : addDays(end, -45) });
      }
    }
  }
  plans.push({ key: `CS04:${month}`, processId: "CS04", clientId: null, title: `Revisão da carteira e do churn de ${monthLabel(month)}`, due: dateIn(month, 5), start: dateIn(month, 1) });
  plans.push({ key: `FIN01:${wk}`, processId: "FIN01", clientId: null, title: `BPO financeiro da semana`, due: friday, start: monday });
  plans.push({ key: `P22:${month}`, processId: "P22", clientId: null, title: `Fechamento financeiro de ${monthLabel(month)}`, due: dateIn(month, 5), start: dateIn(month, 1) });

  const fmap = await functionMap();
  const existing = new Set(
    (await prisma.task.findMany({ where: { recurKey: { in: plans.map((p) => p.key) } }, select: { recurKey: true } })).map((t) => t.recurKey)
  );
  let created = 0;
  for (const p of plans) {
    if (existing.has(p.key)) continue;
    const proc = PROCESSO_BY_ID[p.processId];
    // Não cria tarefa de um período que já passou há mais de 3 dias (evita lixo no primeiro sync).
    if (p.due < addDays(today, -3) && !p.key.startsWith("P21")) continue;
    // período em andamento: prazo nunca nasce no passado
    if (p.due < today) p.due = today;
    await prisma.task.create({
      data: {
        title: p.title,
        description: proc ? `${proc.objetivo}\n\nEtapas:\n${proc.etapas.map((e) => `${e.n}. ${e.etapa}${e.sla ? ` (${e.sla})` : ""}`).join("\n")}` : null,
        clientId: p.clientId,
        assigneeId: proc ? fmap[proc.dono] ?? null : null,
        type: proc ? typeFromFuncao(proc.dono, proc.id) : "ADM",
        status: "A_FAZER",
        startDate: p.start ?? null,
        dueDate: p.due,
        estimateMin: proc ? proc.etapas.reduce((s, e) => s + e.min, 0) : null,
        processId: p.processId,
        source: "RECORRENTE",
        recurKey: p.key,
        createdBy: "sistema",
      },
    });
    created++;
  }
  return created;
}
