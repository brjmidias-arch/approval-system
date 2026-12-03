import { prisma } from "@/lib/prisma";
import { adTotalsByAccount, sumTotals, type AdTotals } from "./metrics";
import { addDays, dayUTC, startOfMonthUTC, todayKey } from "./format";
import { TASK_TYPES } from "./constants";

export type Health = {
  score: number;
  level: "ok" | "atencao" | "risco";
  flags: { text: string; weight: number }[];
};

export type ClientCard = {
  id: string;
  name: string;
  code: string | null;
  status: string;
  services: string[];
  color: string | null;
  mrr: number;
  contractEnd: Date | null;
  openTasks: number;
  overdueTasks: number;
  nextWeekPosts: number;
  ads7: AdTotals | null;
  adsPrev7: AdTotals | null;
  health: Health;
  ownerName: string | null;
};

function level(score: number): Health["level"] {
  return score >= 75 ? "ok" : score >= 50 ? "atencao" : "risco";
}

/** Fim do contrato ativo (início + meses). */
export function contractEnd(c: { startDate: Date; months: number }): Date {
  const e = new Date(c.startDate);
  e.setUTCMonth(e.getUTCMonth() + c.months);
  return e;
}

/**
 * Visão de todos os clientes com saúde calculada. É a base da Órbita, do Painel e da lista de clientes.
 * Regras da saúde (100 = tudo certo):
 *  - tarefa atrasada: -6 cada (máx. -30)
 *  - social media sem post previsto nos próximos 7 dias: -20 (regra da BRJ: semana seguinte pronta até quinta)
 *  - tráfego sem gasto nos últimos 3 dias: -15 · custo por resultado subiu >30% na semana: -15 · acima da meta de CPL: -10
 *  - cobrança atrasada: -20
 *  - contrato vence em ≤60 dias sem renovação: -10
 *  - muitos ajustes pedidos pelo cliente (≥5 em 30 dias): -10
 */
export async function clientCards(opts: { includeInactive?: boolean } = {}): Promise<ClientCard[]> {
  const today = dayUTC(todayKey());
  const clients = await prisma.client.findMany({
    where: opts.includeInactive ? {} : { status: { in: ["ATIVO", "ONBOARDING", "PAUSADO"] } },
    include: {
      contracts: { where: { status: "ATIVO" }, orderBy: { startDate: "desc" } },
      adAccounts: { where: { active: true } },
      goals: true,
      owner: { select: { name: true } },
    },
    orderBy: { name: "asc" },
  });

  const ids = clients.map((c) => c.id);
  const [openByClient, overdueByClient, posts, invoicesLate, adjustments] = await Promise.all([
    prisma.task.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { notIn: ["CONCLUIDO", "BACKLOG"] }, parentId: null }, _count: true }),
    prisma.task.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: { notIn: ["CONCLUIDO", "BACKLOG"] }, dueDate: { lt: today } }, _count: true }),
    prisma.contentItem.groupBy({
      by: ["clientId"],
      where: { clientId: { in: ids }, scheduledDate: { gte: today, lt: addDays(today, 8) }, status: { not: "REJECTED" } },
      _count: true,
    }),
    prisma.invoice.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, status: "ATRASADO" }, _count: true }),
    prisma.adjustmentHistory.groupBy({
      by: ["contentItemId"],
      where: { source: "CLIENTE", createdAt: { gte: addDays(today, -30) } },
      _count: true,
    }),
  ]);
  const cnt = (rows: { clientId: string | null; _count: number }[]) => new Map(rows.map((r) => [r.clientId, r._count]));
  const openMap = cnt(openByClient);
  const overdueMap = cnt(overdueByClient);
  const postMap = cnt(posts);
  const lateMap = cnt(invoicesLate);

  // ajustes do cliente por cliente
  const adjItems = adjustments.length
    ? await prisma.contentItem.findMany({ where: { id: { in: adjustments.map((a) => a.contentItemId) } }, select: { id: true, clientId: true } })
    : [];
  const adjByClient = new Map<string, number>();
  for (const a of adjustments) {
    const cid = adjItems.find((i) => i.id === a.contentItemId)?.clientId;
    if (cid) adjByClient.set(cid, (adjByClient.get(cid) ?? 0) + a._count);
  }

  const accIds = clients.flatMap((c) => c.adAccounts.map((a) => a.id));
  const [ads7, adsPrev7, ads3] = accIds.length
    ? await Promise.all([
        adTotalsByAccount(addDays(today, -7), addDays(today, -1), accIds),
        adTotalsByAccount(addDays(today, -14), addDays(today, -8), accIds),
        adTotalsByAccount(addDays(today, -3), addDays(today, -1), accIds),
      ])
    : [{}, {}, {}];

  return clients.map((c) => {
    const flags: Health["flags"] = [];
    const overdue = overdueMap.get(c.id) ?? 0;
    if (overdue) flags.push({ text: `${overdue} tarefa(s) atrasada(s)`, weight: Math.min(30, overdue * 6) });

    const nextWeekPosts = postMap.get(c.id) ?? 0;
    if (c.services.includes("SOCIAL_MEDIA") && c.status === "ATIVO" && nextWeekPosts === 0)
      flags.push({ text: "Nenhum post previsto nos próximos 7 dias", weight: 20 });

    let a7: AdTotals | null = null;
    let p7: AdTotals | null = null;
    if (c.adAccounts.length) {
      a7 = sumTotals(c.adAccounts.map((a) => ads7[a.id]).filter(Boolean));
      p7 = sumTotals(c.adAccounts.map((a) => adsPrev7[a.id]).filter(Boolean));
      const a3 = sumTotals(c.adAccounts.map((a) => ads3[a.id]).filter(Boolean));
      if (c.services.includes("TRAFEGO") && c.status === "ATIVO" && a3.spend === 0 && p7.spend > 0)
        flags.push({ text: "Anúncios sem gasto nos últimos 3 dias", weight: 15 });
      if (a7.cpr && p7.cpr && a7.cpr > p7.cpr * 1.3)
        flags.push({ text: `Custo por resultado subiu ${Math.round((a7.cpr / p7.cpr - 1) * 100)}% na semana`, weight: 15 });
      const cplGoal = c.goals.find((g) => g.metric === "CPL");
      if (cplGoal && a7.cpr && a7.cpr > cplGoal.target) flags.push({ text: "Custo por lead acima da meta", weight: 10 });
    }

    if (lateMap.get(c.id)) flags.push({ text: "Cobrança em atraso", weight: 20 });

    const active = c.contracts[0];
    const end = active ? contractEnd(active) : null;
    if (end) {
      const left = Math.round((end.getTime() - today.getTime()) / 86400000);
      if (left <= 60) flags.push({ text: left < 0 ? "Contrato vencido" : `Contrato vence em ${left} dias`, weight: 10 });
    }
    const adj = adjByClient.get(c.id) ?? 0;
    if (adj >= 5) flags.push({ text: `${adj} ajustes pedidos pelo cliente em 30 dias`, weight: 10 });

    const score = Math.max(0, 100 - flags.reduce((s, f) => s + f.weight, 0));
    return {
      id: c.id,
      name: c.name,
      code: c.code,
      status: c.status,
      services: c.services,
      color: c.color,
      mrr: c.contracts.reduce((s, ct) => s + Number(ct.monthlyValue), 0),
      contractEnd: end,
      openTasks: openMap.get(c.id) ?? 0,
      overdueTasks: overdue,
      nextWeekPosts,
      ads7: a7,
      adsPrev7: p7,
      health: { score, level: level(score), flags: flags.sort((a, b) => b.weight - a.weight) },
      ownerName: c.owner?.name ?? null,
    };
  });
}

export type MemberLoad = {
  id: string;
  name: string;
  role: string;
  color: string | null;
  capacityMin: number;
  plannedMin: number; // abertas com prazo até 7 dias (inclui atrasadas)
  load: number; // planned / capacity
  open: number;
  overdue: number;
  doing: number;
  doneWeek: number;
  doneMonthByType: Record<string, number>;
  goals: { type: string; target: number; done: number }[];
  level: "livre" | "ok" | "cheio" | "sobrecarregado";
};

/** Carga da equipe: quem está sobrecarregado e quem tem espaço. */
export async function teamLoad(): Promise<MemberLoad[]> {
  const today = dayUTC(todayKey());
  const horizon = addDays(today, 7);
  const monthStart = startOfMonthUTC();
  const weekStart = addDays(today, -((today.getUTCDay() + 6) % 7));
  const members = await prisma.teamMember.findMany({ where: { active: true }, include: { goals: true }, orderBy: { name: "asc" } });

  const [open, done] = await Promise.all([
    prisma.task.findMany({
      where: { assigneeId: { not: null }, status: { notIn: ["CONCLUIDO", "BACKLOG"] } },
      select: { assigneeId: true, dueDate: true, estimateMin: true, spentMin: true, type: true, status: true, subtasks: { select: { id: true }, take: 1 } },
    }),
    prisma.task.findMany({
      where: { completedById: { not: null }, completedAt: { gte: monthStart < weekStart ? monthStart : weekStart } },
      select: { completedById: true, completedAt: true, type: true, subtasks: { select: { id: true }, take: 1 } },
    }),
  ]);

  return members.map((m) => {
    // tarefa-mãe com subtarefas não conta horas (as subtarefas já contam)
    const mine = open.filter((t) => t.assigneeId === m.id && t.subtasks.length === 0);
    const planned = mine
      .filter((t) => !t.dueDate || t.dueDate <= horizon)
      .reduce((s, t) => s + Math.max(0, (t.estimateMin ?? TASK_TYPES[t.type]?.defaultMin ?? 30) - t.spentMin), 0);
    const capacityMin = m.weeklyCapacityHours * 60;
    const load = capacityMin > 0 ? planned / capacityMin : 0;
    const myDone = done.filter((t) => t.completedById === m.id && t.subtasks.length === 0);
    const doneMonthByType: Record<string, number> = {};
    for (const t of myDone) if (t.completedAt && t.completedAt >= monthStart) doneMonthByType[t.type] = (doneMonthByType[t.type] ?? 0) + 1;
    return {
      id: m.id,
      name: m.nickname || m.name,
      role: m.role,
      color: m.color,
      capacityMin,
      plannedMin: planned,
      load,
      open: mine.length,
      overdue: mine.filter((t) => t.dueDate && t.dueDate < today).length,
      doing: mine.filter((t) => t.status === "FAZENDO").length,
      doneWeek: myDone.filter((t) => t.completedAt && t.completedAt >= weekStart).length,
      doneMonthByType,
      goals: m.goals.map((g) => ({ type: g.type, target: g.monthlyTarget, done: doneMonthByType[g.type] ?? 0 })),
      level: load > 1.1 ? "sobrecarregado" : load > 0.85 ? "cheio" : load > 0.4 ? "ok" : "livre",
    };
  });
}
