import { prisma } from "@/lib/prisma";
import { contractEnd } from "./insights";
import { dayUTC, monthKey, shiftMonth, todayKey } from "./format";

function monthRange(key: string): { from: Date; to: Date } {
  const from = new Date(key + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  return { from, to };
}

/** Gera as cobranças do mês para contratos ativos (idempotente por contrato+competência). */
export async function generateInvoices(competence = monthKey()): Promise<number> {
  const { from, to } = monthRange(competence);
  const contracts = await prisma.contract.findMany({ where: { status: "ATIVO", startDate: { lt: to } } });
  let n = 0;
  for (const c of contracts) {
    if (contractEnd(c) <= from) continue;
    const [y, m] = competence.split("-").map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const due = new Date(Date.UTC(y, m - 1, Math.min(c.billingDay, last)));
    const r = await prisma.invoice.upsert({
      where: { contractId_competence: { contractId: c.id, competence } },
      create: { contractId: c.id, clientId: c.clientId, competence, dueDate: due, amount: c.monthlyValue, description: c.title ?? "Mensalidade" },
      update: {},
    });
    if (r.createdAt.getTime() > Date.now() - 60000) n++;
  }
  return n;
}

/** Marca como ATRASADO o que passou do vencimento. */
export async function markOverdue(): Promise<number> {
  const today = dayUTC(todayKey());
  const r = await prisma.invoice.updateMany({ where: { status: "PENDENTE", dueDate: { lt: today } }, data: { status: "ATRASADO" } });
  return r.count;
}

export type MonthFin = { month: string; entradas: number; saidas: number; resultado: number; margem: number | null };

export async function monthSeries(months = 6): Promise<MonthFin[]> {
  const cur = monthKey();
  const keys = Array.from({ length: months }, (_, i) => shiftMonth(cur, i - months + 1));
  const { from } = monthRange(keys[0]);
  const tx = await prisma.transaction.findMany({
    where: { date: { gte: from }, isTransfer: false },
    select: { date: true, type: true, amount: true },
  });
  return keys.map((k) => {
    const rows = tx.filter((t) => t.date.toISOString().slice(0, 7) === k);
    const entradas = rows.filter((t) => t.type === "ENTRADA").reduce((s, t) => s + Number(t.amount), 0);
    const saidas = rows.filter((t) => t.type === "SAIDA").reduce((s, t) => s + Number(t.amount), 0);
    return { month: k, entradas, saidas, resultado: entradas - saidas, margem: entradas > 0 ? (entradas - saidas) / entradas : null };
  });
}

export async function financeSummary() {
  const today = dayUTC(todayKey());
  const series = await monthSeries(6);
  const cur = series[series.length - 1];
  // custo médio = média das saídas dos últimos 3 meses fechados (meta de reserva = 3x)
  const closed = series.slice(-4, -1).filter((m) => m.saidas > 0);
  const avgCost = closed.length ? closed.reduce((s, m) => s + m.saidas, 0) / closed.length : cur.saidas;

  const [contracts, accounts, txByAccount, late, pendingMonth] = await Promise.all([
    prisma.contract.findMany({ where: { status: "ATIVO" }, include: { client: { select: { name: true, status: true } } } }),
    prisma.finAccount.findMany({ where: { active: true } }),
    prisma.transaction.groupBy({ by: ["accountId", "type"], _sum: { amount: true } }),
    prisma.invoice.findMany({ where: { status: "ATRASADO" }, include: { client: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
    prisma.invoice.findMany({
      where: { competence: monthKey(), status: { in: ["PENDENTE", "ATRASADO", "PAGO"] } },
      select: { amount: true, status: true, paidAmount: true },
    }),
  ]);

  const activeContracts = contracts.filter((c) => contractEnd(c) > today);
  const mrr = activeContracts.reduce((s, c) => s + Number(c.monthlyValue), 0);
  const balances = accounts.map((a) => {
    const inn = Number(txByAccount.find((t) => t.accountId === a.id && t.type === "ENTRADA")?._sum.amount ?? 0);
    const out = Number(txByAccount.find((t) => t.accountId === a.id && t.type === "SAIDA")?._sum.amount ?? 0);
    return { id: a.id, name: a.name, type: a.type, balance: Number(a.openingBalance) + inn - out };
  });
  const reserve = balances.filter((b) => b.type === "RESERVA").reduce((s, b) => s + b.balance, 0);
  const cash = balances.filter((b) => b.type !== "RESERVA").reduce((s, b) => s + b.balance, 0);
  const reserveGoal = avgCost * 3;
  const toReceive = pendingMonth.filter((i) => i.status !== "PAGO").reduce((s, i) => s + Number(i.amount), 0);
  const received = pendingMonth.filter((i) => i.status === "PAGO").reduce((s, i) => s + Number(i.paidAmount ?? i.amount), 0);

  const ending = activeContracts
    .map((c) => ({ id: c.id, client: c.client.name, end: contractEnd(c), value: Number(c.monthlyValue) }))
    .filter((c) => (c.end.getTime() - today.getTime()) / 86400000 <= 60)
    .sort((a, b) => a.end.getTime() - b.end.getTime());

  return {
    series,
    current: cur,
    mrr,
    activeContracts: activeContracts.length,
    ticket: activeContracts.length ? mrr / activeContracts.length : 0,
    avgCost,
    reserve,
    reserveGoal,
    cash,
    balances,
    late: late.map((i) => ({ id: i.id, client: i.client.name, amount: Number(i.amount), due: i.dueDate })),
    lateTotal: late.reduce((s, i) => s + Number(i.amount), 0),
    toReceive,
    received,
    ending,
  };
}

/** Faixas de margem da BRJ: <30% alerta, 35–40% respira, 50%+ ideal. */
export function marginTone(m: number | null): { tone: string; text: string } {
  if (m == null) return { tone: "zinc", text: "sem dados" };
  if (m >= 0.5) return { tone: "emerald", text: "ideal" };
  if (m >= 0.35) return { tone: "emerald", text: "saudável" };
  if (m >= 0.3) return { tone: "amber", text: "apertada" };
  return { tone: "red", text: "alerta" };
}
