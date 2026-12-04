import { prisma } from "@/lib/prisma";
import { adTotalsByAccount, sumTotals, type AdTotals } from "./metrics";
import { addDays, dayUTC, startOfMonthUTC, todayKey } from "./format";
import { TASK_TYPES } from "./constants";
import { CHURN_LABEL, churnFloor, classify, HEALTH_CLASS, HEALTH_DIMS, type HealthClass, type HealthDim } from "./pant";

export type Health = {
  score: number;
  level: "ok" | "atencao" | "risco";
  flags: { text: string; weight: number }[];
  /** Health score Pant: 6 dimensões do cliente + entrega da BRJ, 0 a 10 cada. */
  dims: Record<HealthDim, number>;
  cls: HealthClass;
  churnSignals: string[];
  lastCheckin: string | null;
  checkinDue: boolean;
  action: string;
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

const LEVEL: Record<HealthClass, Health["level"]> = { VERDE: "ok", AMARELO: "atencao", VERMELHO: "risco" };
const RANK: Record<HealthClass, number> = { VERDE: 0, AMARELO: 1, VERMELHO: 2 };
const worst = (...c: (HealthClass | null | undefined)[]) =>
  c.filter((x): x is HealthClass => !!x).reduce<HealthClass>((a, b) => (RANK[b] > RANK[a] ? b : a), "VERDE");
const clamp = (n: number) => Math.max(0, Math.min(10, Math.round(n * 10) / 10));

/** Fim do contrato ativo (início + meses). */
export function contractEnd(c: { startDate: Date; months: number }): Date {
  const e = new Date(c.startDate);
  e.setUTCMonth(e.getUTCMonth() + c.months);
  return e;
}

/**
 * Visão de todos os clientes com saúde calculada. É a base da Órbita, do Painel e da lista de clientes.
 * Health score Pant (0 a 100 = média das dimensões × 10):
 *  Engajamento, Adoção, Resultado, Percepção de valor, Alinhamento de expectativa, Risco financeiro (Pant) + Entrega BRJ.
 *  Valor e expectativa vêm do check-in semanal; o resto é calculado dos dados (tarefas, aprovações, anúncios, cobranças, contrato).
 *  Verde ≥ 70 · Amarelo 50 a 69 · Vermelho < 50. Sinais de churn puxam a cor: 1 sinal = no mínimo amarelo; 2 ou 1 grave = vermelho.
 *  A cor marcada à mão no check-in também vale (fica a pior das duas).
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
  const [openByClient, overdueByClient, posts, invoicesLate, adjustments, checkins, waitingApproval, lateScripts] = await Promise.all([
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
    prisma.clientCheckin.findMany({ where: { clientId: { in: ids }, weekOf: { gte: addDays(today, -35) } }, orderBy: { weekOf: "desc" } }),
    prisma.contentItem.groupBy({
      by: ["clientId"],
      where: { clientId: { in: ids }, clientReviewAt: { lt: addDays(today, -3) }, approvalItem: { status: "PENDING" } },
      _count: true,
    }),
    prisma.script.groupBy({
      by: ["clientId"],
      where: { clientId: { in: ids }, scriptDeadline: { lt: today }, stage: { in: ["PRE_ROTEIRO", "ROTEIRIZACAO"] } },
      _count: true,
    }),
  ]);
  const cnt = (rows: { clientId: string | null; _count: number }[]) => new Map(rows.map((r) => [r.clientId, r._count]));
  const openMap = cnt(openByClient);
  const overdueMap = cnt(overdueByClient);
  const postMap = cnt(posts);
  const lateMap = cnt(invoicesLate);
  const waitMap = cnt(waitingApproval);
  const lateScriptMap = new Map(lateScripts.map((r) => [r.clientId, r._count]));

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
    const myCheckins = checkins.filter((k) => k.clientId === c.id);
    const last = myCheckins[0] ?? null;
    const recent = last && last.weekOf >= addDays(today, -14) ? last : null;
    const signals = recent?.churnSignals ?? [];
    const has = (k: string) => signals.includes(k);

    // ----- Entrega BRJ
    const overdue = overdueMap.get(c.id) ?? 0;
    const nextWeekPosts = postMap.get(c.id) ?? 0;
    const lateScr = lateScriptMap.get(c.id) ?? 0;
    let entrega = 10;
    if (overdue) {
      entrega -= Math.min(6, overdue * 1.5);
      flags.push({ text: `${overdue} tarefa(s) atrasada(s)`, weight: Math.min(30, overdue * 6) });
    }
    if (c.services.includes("SOCIAL_MEDIA") && c.status === "ATIVO" && nextWeekPosts === 0) {
      entrega -= 3;
      flags.push({ text: "Nenhum post previsto nos próximos 7 dias", weight: 20 });
    }
    if (lateScr) {
      entrega -= Math.min(3, lateScr);
      flags.push({ text: `${lateScr} roteiro(s) com prazo vencido`, weight: 10 });
    }

    // ----- Resultado (anúncios + metas)
    let resultado = 7;
    let a7: AdTotals | null = null;
    let p7: AdTotals | null = null;
    if (c.adAccounts.length) {
      a7 = sumTotals(c.adAccounts.map((a) => ads7[a.id]).filter(Boolean));
      p7 = sumTotals(c.adAccounts.map((a) => adsPrev7[a.id]).filter(Boolean));
      const a3 = sumTotals(c.adAccounts.map((a) => ads3[a.id]).filter(Boolean));
      if (c.services.includes("TRAFEGO") && c.status === "ATIVO" && a3.spend === 0 && p7.spend > 0) {
        resultado -= 3;
        flags.push({ text: "Anúncios sem gasto nos últimos 3 dias", weight: 15 });
      }
      if (a7.cpr && p7.cpr && a7.cpr > p7.cpr * 1.3) {
        resultado -= 3;
        flags.push({ text: `Custo por resultado subiu ${Math.round((a7.cpr / p7.cpr - 1) * 100)}% na semana`, weight: 15 });
      } else if (a7.cpr && p7.cpr && a7.cpr < p7.cpr * 0.9) resultado += 2;
      const cplGoal = c.goals.find((g) => g.metric === "CPL");
      if (cplGoal && a7.cpr) {
        if (a7.cpr > cplGoal.target) {
          resultado -= 2;
          flags.push({ text: "Custo por lead acima da meta", weight: 10 });
        } else resultado += 1;
      }
    }
    if (recent?.numbersShared) resultado += 1;
    if (has("NAO_VE_RESULTADO")) resultado = Math.min(resultado, 3);

    // ----- Engajamento
    let engajamento = 7;
    if (recent) engajamento = recent.responded ? 9 : recent.sent ? 4 : 6;
    const waiting = waitMap.get(c.id) ?? 0;
    if (waiting) {
      engajamento -= 2;
      flags.push({ text: `${waiting} conteúdo(s) esperando aprovação do cliente há mais de 3 dias`, weight: 8 });
    }
    if (has("DEMORA_RESPONDER")) engajamento -= 3;
    if (has("SUMIU_CHECKIN")) engajamento -= 3;

    // ----- Adoção
    let adocao = 8;
    const adj = adjByClient.get(c.id) ?? 0;
    if (adj >= 5) {
      adocao -= 2;
      flags.push({ text: `${adj} ajustes pedidos pelo cliente em 30 dias`, weight: 10 });
    }
    if (waiting >= 3) adocao -= 2;
    if (has("PAROU_MATERIAL")) adocao -= 4;

    // ----- Percepção de valor e expectativa (check-in)
    let valor = recent?.valueScore ?? 7;
    if (has("RECLAMA_PRECO")) valor -= 2;
    let expectativa = recent?.expectationScore ?? 7;
    if (has("COMPARA_CONCORRENTE")) expectativa -= 2;
    if (has("MUDOU_TOM")) expectativa -= 2;

    // ----- Risco financeiro
    let financeiro = 10;
    if (lateMap.get(c.id)) {
      financeiro = 2;
      flags.push({ text: "Cobrança em atraso", weight: 20 });
    }
    const active = c.contracts[0];
    const end = active ? contractEnd(active) : null;
    if (end) {
      const left = Math.round((end.getTime() - today.getTime()) / 86400000);
      if (left <= 60) {
        financeiro -= left < 0 ? 5 : left <= 45 ? 3 : 1;
        flags.push({ text: left < 0 ? "Contrato vencido" : `Contrato vence em ${left} dias`, weight: 10 });
      }
    }
    if (has("VAMOS_PAUSAR") || has("MES_QUE_VEM")) financeiro -= 4;

    // ----- Check-in em dia?
    const startedLongAgo = !c.startedAt || c.startedAt < addDays(today, -10);
    const checkinDue = c.status === "ATIVO" && startedLongAgo && (!last || last.weekOf < addDays(today, -8));
    if (checkinDue) flags.push({ text: last ? "Check-in semanal atrasado" : "Sem check-in registrado", weight: 5 });
    for (const sg of signals) flags.push({ text: `Sinal de churn: ${CHURN_LABEL[sg] ?? sg}`, weight: 25 });

    const dims = {
      engajamento: clamp(engajamento),
      adocao: clamp(adocao),
      resultado: clamp(resultado),
      valor: clamp(valor),
      expectativa: clamp(expectativa),
      financeiro: clamp(financeiro),
      entrega: clamp(entrega),
    } as Record<HealthDim, number>;
    const score = Math.round((HEALTH_DIMS.reduce((s, d) => s + dims[d.key], 0) / HEALTH_DIMS.length) * 10);
    const manual = recent?.classification as HealthClass | undefined;
    const cls = worst(classify(score), churnFloor(signals), manual && HEALTH_CLASS[manual] ? manual : null);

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
      health: {
        score,
        level: LEVEL[cls],
        flags: flags.sort((a, b) => b.weight - a.weight),
        dims,
        cls,
        churnSignals: signals,
        lastCheckin: last ? last.weekOf.toISOString().slice(0, 10) : null,
        checkinDue,
        action: recent?.action || HEALTH_CLASS[cls].action,
      },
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
