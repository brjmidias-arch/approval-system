"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { actionUser } from "@/lib/os/session";
import { addDays, dayUTC, todayKey } from "@/lib/os/format";
import { CHURN_SIGNALS, HEALTH_CLASS } from "@/lib/os/pant";

type Res<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
async function wrap<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    console.error("[pant action]", e);
    return { ok: false, error: (e as Error).message || "Erro inesperado" };
  }
}
const dt = (v: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : v.length === 16 ? `${v}:00-03:00` : v);
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const score = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v))) : null);
function mondayOf(ymd: string): Date {
  const d = dayUTC(ymd);
  return addDays(d, -((d.getUTCDay() + 6) % 7));
}

async function admin() {
  const u = await actionUser();
  if (u.role !== "ADMIN") throw new Error("Somente administradores.");
  return u;
}

// ======================= SUCESSO DO CLIENTE =======================

export type CheckinInput = {
  weekOf?: string;
  sent?: boolean;
  responded?: boolean;
  numbersShared?: boolean;
  done?: string | null;
  working?: string | null;
  notWorking?: string | null;
  nextFocus?: string | null;
  risk?: string | null;
  valueScore?: number | null;
  expectationScore?: number | null;
  churnSignals?: string[];
  classification?: string | null;
  action?: string | null;
};

export async function saveCheckin(clientId: string, input: CheckinInput) {
  return wrap(async () => {
    const u = await actionUser();
    const weekOf = mondayOf(input.weekOf ?? todayKey());
    const valid = new Set(CHURN_SIGNALS.map((c) => c.key));
    const data = {
      sent: !!input.sent,
      responded: !!input.responded,
      numbersShared: !!input.numbersShared,
      done: s(input.done),
      working: s(input.working),
      notWorking: s(input.notWorking),
      nextFocus: s(input.nextFocus),
      risk: s(input.risk),
      valueScore: score(input.valueScore),
      expectationScore: score(input.expectationScore),
      churnSignals: (input.churnSignals ?? []).filter((x) => valid.has(x)),
      classification: input.classification && input.classification in HEALTH_CLASS ? input.classification : null,
      action: s(input.action),
    };
    const row = await prisma.clientCheckin.upsert({
      where: { clientId_weekOf: { clientId, weekOf } },
      create: { clientId, weekOf, createdBy: u.name, ...data },
      update: data,
    });
    // registra na linha do tempo quando há sinal de churn ou cor marcada vermelha
    if (data.churnSignals.length || data.classification === "VERMELHO") {
      await prisma.clientEvent.create({
        data: {
          clientId,
          type: "ALERTA",
          title: data.classification === "VERMELHO" ? "Check-in: cliente vermelho" : "Check-in: sinal de churn",
          description: [data.churnSignals.map((k) => CHURN_SIGNALS.find((c) => c.key === k)?.label).join(", "), data.action].filter(Boolean).join("\n"),
          date: new Date(),
          createdBy: u.name,
        },
      });
    }
    return row.id;
  });
}

export async function deleteCheckin(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.clientCheckin.delete({ where: { id } });
  });
}

export type PlanItem = { id: string; text: string; owner?: string | null; due?: string | null; done?: boolean };

export async function saveCsOnboarding(
  clientId: string,
  input: { onboardingCallAt?: string | null; kickoffAt?: string | null; checkinWeekday?: number; record?: Record<string, string>; plan15?: PlanItem[] }
) {
  return wrap(async () => {
    const u = await actionUser();
    const before = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { onboardingCallAt: true, kickoffAt: true } });
    const data: Prisma.ClientUpdateInput = {};
    if (input.onboardingCallAt !== undefined) data.onboardingCallAt = input.onboardingCallAt ? dt(input.onboardingCallAt) : null;
    if (input.kickoffAt !== undefined) data.kickoffAt = input.kickoffAt ? dayUTC(input.kickoffAt.slice(0, 10)) : null;
    if (input.checkinWeekday !== undefined) data.checkinWeekday = Math.max(0, Math.min(6, input.checkinWeekday));
    if (input.record !== undefined) data.onboardingRecord = input.record as Prisma.InputJsonValue;
    if (input.plan15 !== undefined)
      data.plan15 = input.plan15.filter((p) => p.text?.trim()).map((p) => ({ ...p, text: p.text.trim() })) as unknown as Prisma.InputJsonValue;
    await prisma.client.update({ where: { id: clientId }, data });
    const ev = (title: string) => prisma.clientEvent.create({ data: { clientId, type: "MARCO", title, date: new Date(), createdBy: u.name } });
    if (input.onboardingCallAt && !before.onboardingCallAt) await ev("Call de onboarding agendada");
    if (input.kickoffAt && !before.kickoffAt) await ev("Kickoff com plano de 15 dias");
  });
}

export async function togglePlanItem(clientId: string, itemId: string) {
  return wrap(async () => {
    await actionUser();
    const c = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { plan15: true } });
    const plan = ((c.plan15 as PlanItem[] | null) ?? []).map((p) => (p.id === itemId ? { ...p, done: !p.done } : p));
    await prisma.client.update({ where: { id: clientId }, data: { plan15: plan as unknown as Prisma.InputJsonValue } });
  });
}

// ======================= CHECKLISTS (rituais, rotinas, arsenal) =======================

/** Checklist guardado em Setting (valor JSON). key ex.: "checklist:cs_semanal:2026-W49". */
export async function toggleChecklist(key: string, item: string) {
  return wrap(async () => {
    await actionUser();
    const k = `checklist:${key}`;
    const row = await prisma.setting.findUnique({ where: { key: k } });
    let list: string[] = [];
    try {
      list = row ? JSON.parse(row.value) : [];
    } catch {
      list = [];
    }
    list = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
    await prisma.setting.upsert({ where: { key: k }, create: { key: k, value: JSON.stringify(list) }, update: { value: JSON.stringify(list) } });
  });
}

// ======================= COMERCIAL: KPIs diários =======================

export type KpiInput = {
  date: string;
  channel: string;
  spend?: number | null;
  leads?: number | null;
  mqls?: number | null;
  approaches?: number | null;
  replies?: number | null;
  connected?: number | null;
  scheduled?: number | null;
  held?: number | null;
  sales?: number | null;
  notes?: string | null;
};

export async function saveDailyKpi(input: KpiInput) {
  return wrap(async () => {
    const u = await actionUser();
    if (!input.date || !input.channel) throw new Error("Informe a data e o canal.");
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const i = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
    const data = {
      spend: n(input.spend),
      leads: i(input.leads),
      mqls: i(input.mqls),
      approaches: i(input.approaches),
      replies: i(input.replies),
      connected: i(input.connected),
      scheduled: i(input.scheduled),
      held: i(input.held),
      sales: i(input.sales),
      notes: s(input.notes),
      createdBy: u.name,
    };
    const date = dayUTC(input.date);
    await prisma.dailyKpi.upsert({ where: { date_channel: { date, channel: input.channel } }, create: { date, channel: input.channel, ...data }, update: data });
  });
}

export async function deleteDailyKpi(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.dailyKpi.delete({ where: { id } });
  });
}

// ======================= FINANCEIRO: contas a pagar e classe de custo =======================

export async function createPayable(input: { description: string; category: string; costClass: string; amount: number; dueDate: string; recurring?: boolean; notes?: string | null }) {
  return wrap(async () => {
    await admin();
    if (!input.description?.trim() || !(input.amount > 0) || !input.dueDate) throw new Error("Descrição, valor e vencimento são obrigatórios.");
    await prisma.payable.create({
      data: {
        description: input.description.trim(),
        category: input.category || "Outros",
        costClass: input.costClass || "ESSENCIAL",
        amount: input.amount,
        dueDate: dayUTC(input.dueDate),
        recurring: !!input.recurring,
        notes: s(input.notes),
      },
    });
  });
}

/** Marca como paga e lança a saída no caixa. Recorrente gera a do mês seguinte. */
export async function payPayable(id: string, opts: { date: string; accountId: string | null }) {
  return wrap(async () => {
    await admin();
    const p = await prisma.payable.findUniqueOrThrow({ where: { id } });
    if (p.status === "PAGO") throw new Error("Já está paga.");
    const date = dayUTC(opts.date || todayKey());
    await prisma.$transaction(async (tx) => {
      await tx.payable.update({ where: { id }, data: { status: "PAGO", paidAt: date, accountId: opts.accountId } });
      await tx.transaction.create({
        data: {
          date,
          type: "SAIDA",
          category: p.category,
          description: p.description,
          amount: p.amount,
          accountId: opts.accountId,
          costClass: p.costClass,
          competence: p.dueDate.toISOString().slice(0, 7),
        },
      });
      if (p.recurring) {
        const next = new Date(p.dueDate);
        next.setUTCMonth(next.getUTCMonth() + 1);
        const exists = await tx.payable.findFirst({ where: { description: p.description, dueDate: next } });
        if (!exists)
          await tx.payable.create({
            data: { description: p.description, category: p.category, costClass: p.costClass, amount: p.amount, dueDate: next, recurring: true, notes: p.notes },
          });
      }
    });
  });
}

export async function deletePayable(id: string) {
  return wrap(async () => {
    await admin();
    await prisma.payable.delete({ where: { id } });
  });
}

export async function setTransactionClass(id: string, patch: { costClass?: string | null; competence?: string | null }) {
  return wrap(async () => {
    await admin();
    await prisma.transaction.update({
      where: { id },
      data: {
        ...(patch.costClass !== undefined ? { costClass: patch.costClass || null } : {}),
        ...(patch.competence !== undefined ? { competence: patch.competence || null } : {}),
      },
    });
  });
}
