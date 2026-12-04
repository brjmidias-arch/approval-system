// PantFinance: competência x caixa, indicadores, reserva em fases e caixa 30/60/90.
import { prisma } from "@/lib/prisma";
import { contractEnd } from "./insights";
import { adTotalsByAccount, sumTotals } from "./metrics";
import { addDays, dayUTC, monthKey, shiftMonth, todayKey } from "./format";
import { RESERVE_PHASES } from "./pant";

const n = (v: unknown) => Number(v ?? 0);
const range = (m: string) => {
  const from = new Date(m + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  return { from, to };
};
const ACQ = /tráfego|trafego|marketing|comercial|comiss/i;
const NON_OP = /imposto|juros|retirada|distribui|empréstimo|emprestimo/i;

export async function pantFinance(month = monthKey()) {
  const today = dayUTC(todayKey());
  const { from, to } = range(month);
  const back3 = range(shiftMonth(month, -3)).from;

  const [contracts, invoicesMonth, txMonthCash, txComp, tx3, payables, accounts, txByAccount, agencyAccs, proposals, invoicesOpen] = await Promise.all([
    prisma.contract.findMany(),
    prisma.invoice.findMany({ where: { competence: month, status: { not: "CANCELADO" } } }),
    prisma.transaction.findMany({ where: { date: { gte: from, lt: to }, isTransfer: false } }),
    prisma.transaction.findMany({ where: { isTransfer: false, OR: [{ competence: month }, { competence: null, date: { gte: from, lt: to } }] } }),
    prisma.transaction.findMany({ where: { isTransfer: false, type: "SAIDA", date: { gte: back3, lt: from } } }),
    prisma.payable.findMany({ where: { status: "ABERTO" }, orderBy: { dueDate: "asc" } }),
    prisma.finAccount.findMany({ where: { active: true } }),
    prisma.transaction.groupBy({ by: ["accountId", "type"], _sum: { amount: true } }),
    prisma.adAccount.findMany({ where: { isAgency: true }, select: { id: true } }),
    prisma.lead.findMany({ where: { stage: "PROPOSTA" }, select: { value: true } }),
    prisma.invoice.findMany({ where: { status: { in: ["PENDENTE", "ATRASADO"] } }, include: { client: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
  ]);

  // ----- Receita recorrente
  const active = contracts.filter((c) => c.status === "ATIVO" && contractEnd(c) > today);
  const mrr = active.reduce((s, c) => s + n(c.monthlyValue), 0);
  const started = contracts.filter((c) => c.startDate >= from && c.startDate < to);
  const mrrNovo = started.reduce((s, c) => s + n(c.monthlyValue), 0);
  const tcv = started.reduce((s, c) => s + n(c.monthlyValue) * c.months + n(c.setupValue), 0);
  const churned = contracts.filter((c) => ["ENCERRADO", "CANCELADO"].includes(c.status) && contractEnd(c) >= from && contractEnd(c) < to);
  const mrrChurn = churned.reduce((s, c) => s + n(c.monthlyValue), 0);
  const mrrStart = mrr - mrrNovo + mrrChurn;
  const churnRate = mrrStart > 0 ? mrrChurn / mrrStart : null;

  // ----- Competência x caixa
  const faturado = invoicesMonth.reduce((s, i) => s + n(i.amount), 0) + txComp.filter((t) => t.type === "ENTRADA" && !t.invoiceId).reduce((s, t) => s + n(t.amount), 0);
  const custoComp = txComp.filter((t) => t.type === "SAIDA").reduce((s, t) => s + n(t.amount), 0);
  const caixaIn = txMonthCash.filter((t) => t.type === "ENTRADA").reduce((s, t) => s + n(t.amount), 0);
  const caixaOut = txMonthCash.filter((t) => t.type === "SAIDA").reduce((s, t) => s + n(t.amount), 0);
  const byClass = (rows: typeof txComp) => {
    const out: Record<string, number> = { ESSENCIAL: 0, ALAVANCADOR: 0, OPCIONAL: 0, SEM_CLASSE: 0 };
    for (const t of rows.filter((x) => x.type === "SAIDA")) out[t.costClass ?? "SEM_CLASSE"] = (out[t.costClass ?? "SEM_CLASSE"] ?? 0) + n(t.amount);
    return out;
  };
  const classes = byClass(txComp);
  const unclassified = txComp.filter((t) => t.type === "SAIDA" && !t.costClass).length;
  const opCost = txComp.filter((t) => t.type === "SAIDA" && !NON_OP.test(t.category)).reduce((s, t) => s + n(t.amount), 0);
  const ebitda = faturado - opCost;
  const margemComp = faturado > 0 ? (faturado - custoComp) / faturado : null;
  const margemCaixa = caixaIn > 0 ? (caixaIn - caixaOut) / caixaIn : null;

  // ----- CAC, LTV, payback
  const ads = agencyAccs.length ? sumTotals(Object.values(await adTotalsByAccount(from, addDays(to, -1), agencyAccs.map((a) => a.id)))).spend : 0;
  const acqTx = txComp.filter((t) => t.type === "SAIDA" && ACQ.test(t.category)).reduce((s, t) => s + n(t.amount), 0);
  const acqCost = Math.max(ads, acqTx); // o tráfego da BRJ pode estar lançado como saída: não soma duas vezes
  const cac = started.length ? acqCost / started.length : null;
  const ticket = active.length ? mrr / active.length : 0;
  const allMonths = contracts.length ? contracts.reduce((s, c) => s + c.months, 0) / contracts.length : 6;
  const lifeMonths = churnRate && churnRate > 0 ? Math.min(36, 1 / churnRate) : allMonths;
  const margin = margemComp ?? margemCaixa ?? 0.35;
  const ltv = ticket * Math.max(0, margin) * lifeMonths;
  const payback = cac && ticket * margin > 0 ? cac / (ticket * margin) : null;

  // ----- Reserva em fases (custo fixo essencial)
  const ess3 = tx3.filter((t) => t.costClass === "ESSENCIAL").reduce((s, t) => s + n(t.amount), 0) / 3;
  const all3 = tx3.reduce((s, t) => s + n(t.amount), 0) / 3;
  const essentialMonthly = ess3 > 0 ? ess3 : all3 > 0 ? all3 * 0.8 : custoComp;
  const fixedMonthly = all3 > 0 ? all3 : custoComp;
  const breakEvenClients = ticket > 0 ? Math.ceil(fixedMonthly / ticket) : null;
  const balances = accounts.map((a) => {
    const inn = n(txByAccount.find((t) => t.accountId === a.id && t.type === "ENTRADA")?._sum.amount);
    const out = n(txByAccount.find((t) => t.accountId === a.id && t.type === "SAIDA")?._sum.amount);
    return { id: a.id, name: a.name, type: a.type, balance: n(a.openingBalance) + inn - out };
  });
  const reserve = balances.filter((b) => b.type === "RESERVA").reduce((s, b) => s + b.balance, 0);
  const cash = balances.filter((b) => b.type !== "RESERVA").reduce((s, b) => s + b.balance, 0);
  const phases = RESERVE_PHASES.map((m) => ({ months: m, target: essentialMonthly * m, done: essentialMonthly > 0 && reserve >= essentialMonthly * m }));
  const phase = phases.filter((p) => p.done).length;

  // ----- Caixa 30/60/90
  const windows = [30, 60, 90].map((d) => {
    const end = addDays(today, d);
    const confirmado = invoicesOpen.filter((i) => i.dueDate <= end && i.status === "PENDENTE").reduce((s, i) => s + n(i.amount), 0);
    const atrasado = invoicesOpen.filter((i) => i.status === "ATRASADO").reduce((s, i) => s + n(i.amount), 0);
    // provável: mensalidades de contratos ativos dos meses ainda sem cobrança gerada
    let provavel = 0;
    for (const c of active) {
      const endC = contractEnd(c);
      for (let k = 0; k <= Math.ceil(d / 30); k++) {
        const m = shiftMonth(monthKey(), k);
        const [y, mo] = m.split("-").map(Number);
        const due = new Date(Date.UTC(y, mo - 1, Math.min(c.billingDay, 28)));
        if (due <= today || due > end || due >= endC) continue;
        if (invoicesOpen.some((i) => i.contractId === c.id && i.competence === m)) continue;
        if (invoicesMonth.some((i) => i.contractId === c.id && i.competence === m)) continue;
        provavel += n(c.monthlyValue);
      }
    }
    const oportunidade = proposals.reduce((s, l) => s + n(l.value), 0) * 0.4;
    // a pagar: contas lançadas + recorrentes projetadas para os meses seguintes
    let pagar = payables.filter((p) => p.dueDate <= end).reduce((s, p) => s + n(p.amount), 0);
    for (const p of payables.filter((x) => x.recurring)) {
      for (let k = 1; k <= 3; k++) {
        const due = new Date(p.dueDate);
        due.setUTCMonth(due.getUTCMonth() + k);
        if (due <= end) pagar += n(p.amount);
      }
    }
    const saldo = cash + confirmado + provavel - pagar;
    return { days: d, confirmado, provavel, oportunidade, atrasado, pagar, saldo, saldoComOportunidade: saldo + oportunidade };
  });

  return {
    month,
    mrr, arr: mrr * 12, mrrNovo, mrrChurn, churnRate, tcv, newContracts: started.length, ticket,
    faturado, custoComp, caixaIn, caixaOut, margemComp, margemCaixa, ebitda,
    classes, unclassified,
    acqCost, cac, ltv, ltvCac: cac ? ltv / cac : null, payback, lifeMonths,
    essentialMonthly, fixedMonthly, breakEvenClients, reserve, cash, balances, phases, phase,
    windows, payables, invoicesOpen,
  };
}

/** Painel do BPO semanal: responde as 7 perguntas com os dados. */
export async function bpoWeek() {
  const today = dayUTC(todayKey());
  const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
  const [week, prev60, payNext, recNext, late] = await Promise.all([
    prisma.transaction.findMany({ where: { date: { gte: monday, lte: addDays(monday, 6) }, isTransfer: false } }),
    prisma.transaction.findMany({ where: { date: { gte: addDays(monday, -60), lt: monday }, type: "SAIDA" }, select: { category: true, description: true } }),
    prisma.payable.findMany({ where: { status: "ABERTO", dueDate: { lte: addDays(today, 7) } }, orderBy: { dueDate: "asc" } }),
    prisma.invoice.findMany({ where: { status: "PENDENTE", dueDate: { lte: addDays(today, 7) } }, include: { client: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
    prisma.invoice.findMany({ where: { status: "ATRASADO" }, include: { client: { select: { name: true } } }, orderBy: { dueDate: "asc" } }),
  ]);
  const known = new Set(prev60.map((t) => `${t.category}|${(t.description ?? "").toLowerCase().slice(0, 20)}`));
  const newCosts = week.filter((t) => t.type === "SAIDA" && !known.has(`${t.category}|${(t.description ?? "").toLowerCase().slice(0, 20)}`));
  return {
    monday,
    entradas: week.filter((t) => t.type === "ENTRADA").reduce((s, t) => s + n(t.amount), 0),
    saidas: week.filter((t) => t.type === "SAIDA").reduce((s, t) => s + n(t.amount), 0),
    payNext,
    recNext,
    late,
    newCosts,
  };
}
