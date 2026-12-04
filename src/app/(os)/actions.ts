"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { actionUser } from "@/lib/os/session";
import { generateOnboarding, checkOnboardingDone } from "@/lib/os/onboarding";
import { generateInvoices } from "@/lib/os/finance";
import { runSync } from "@/lib/os/sync";
import { TASK_TYPES } from "@/lib/os/constants";
import { dayUTC, monthKey } from "@/lib/os/format";

type Res<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };

async function wrap<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    console.error("[os action]", e);
    return { ok: false, error: (e as Error).message || "Erro inesperado" };
  }
}

const d = (v: string | null | undefined) => (v ? dayUTC(v.slice(0, 10)) : null);
/** datetime-local vindo do navegador é horário de Brasília. */
const dtBR = (v: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : v.length === 16 ? `${v}:00-03:00` : v);
const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

// ======================= TAREFAS =======================

export type TaskInput = {
  title: string;
  description?: string | null;
  clientId?: string | null;
  assigneeId?: string | null;
  type?: string;
  status?: string;
  priority?: string;
  dueDate?: string | null;
  startDate?: string | null;
  estimateMin?: number | null;
  parentId?: string | null;
  links?: { label: string; url: string }[];
};

export async function createTask(input: TaskInput) {
  return wrap(async () => {
    const u = await actionUser();
    if (!input.title?.trim()) throw new Error("Dê um título para a tarefa.");
    const type = input.type ?? "OUTRO";
    const t = await prisma.task.create({
      data: {
        title: input.title.trim(),
        description: s(input.description),
        clientId: input.clientId || null,
        assigneeId: input.assigneeId || null,
        type,
        status: input.status ?? "A_FAZER",
        priority: input.priority ?? "NORMAL",
        dueDate: d(input.dueDate),
        startDate: d(input.startDate),
        estimateMin: input.estimateMin ?? TASK_TYPES[type]?.defaultMin ?? null,
        parentId: input.parentId || null,
        links: input.links ?? undefined,
        createdBy: u.name,
        source: "MANUAL",
      },
    });
    return t.id;
  });
}

export async function updateTask(id: string, patch: Partial<TaskInput> & { spentMin?: number }) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.TaskUncheckedUpdateInput = {};
    if (patch.title !== undefined) data.title = patch.title.trim();
    if (patch.description !== undefined) data.description = s(patch.description);
    if (patch.clientId !== undefined) data.clientId = patch.clientId || null;
    if (patch.assigneeId !== undefined) data.assigneeId = patch.assigneeId || null;
    if (patch.type !== undefined) data.type = patch.type;
    if (patch.priority !== undefined) data.priority = patch.priority;
    if (patch.dueDate !== undefined) data.dueDate = d(patch.dueDate);
    if (patch.startDate !== undefined) data.startDate = d(patch.startDate);
    if (patch.estimateMin !== undefined) data.estimateMin = patch.estimateMin;
    if (patch.spentMin !== undefined) data.spentMin = patch.spentMin;
    if (patch.links !== undefined) data.links = patch.links;
    await prisma.task.update({ where: { id }, data });
    if (patch.status !== undefined) await applyStatus(id, patch.status);
  });
}

/** Mudança de status com as regras da esteira: quem conclui fica registrado (mesmo se o card mudar de dono depois). */
async function applyStatus(id: string, status: string) {
  const u = await actionUser();
  const t = await prisma.task.findUniqueOrThrow({ where: { id } });
  const data: Prisma.TaskUncheckedUpdateInput = { status };
  if (status === "CONCLUIDO" && t.status !== "CONCLUIDO") {
    data.completedAt = new Date();
    data.completedById = t.assigneeId ?? u.teamMemberId ?? null;
    if (t.timerStartedAt) {
      data.spentMin = t.spentMin + Math.round((Date.now() - t.timerStartedAt.getTime()) / 60000);
      data.timerStartedAt = null;
    }
  } else if (status !== "CONCLUIDO" && t.status === "CONCLUIDO") {
    data.completedAt = null;
    data.completedById = null;
  }
  if (status === "FAZENDO" && !t.timerStartedAt && t.status !== "FAZENDO") data.timerStartedAt = new Date();
  if (status !== "FAZENDO" && t.timerStartedAt && status !== "CONCLUIDO") {
    data.spentMin = t.spentMin + Math.round((Date.now() - t.timerStartedAt.getTime()) / 60000);
    data.timerStartedAt = null;
  }
  await prisma.task.update({ where: { id }, data });

  // tarefa-mãe conclui sozinha quando todas as subtarefas terminam
  if (status === "CONCLUIDO" && t.parentId) {
    const open = await prisma.task.count({ where: { parentId: t.parentId, status: { not: "CONCLUIDO" } } });
    if (open === 0) await applyStatus(t.parentId, "CONCLUIDO");
  }
  // tarefa ligada a um roteiro: concluir a captação/edição avança a etapa do roteiro
  if (status === "CONCLUIDO" && t.scriptId) {
    const sc = await prisma.script.findUnique({ where: { id: t.scriptId } });
    if (sc) {
      const order = ["PRE_ROTEIRO", "ROTEIRIZACAO", "APROVACAO_ROTEIRO", "CAPTACAO", "PRODUCAO", "REVISAO_INTERNA"];
      const target = t.type === "CAPTACAO" ? "PRODUCAO" : "REVISAO_INTERNA";
      if (order.includes(sc.stage) && order.indexOf(sc.stage) < order.indexOf(target))
        await prisma.script.update({ where: { id: sc.id }, data: { stage: target } });
    }
  }
  if (status === "CONCLUIDO" && t.clientId) {
    if (t.source === "ONBOARDING") await checkOnboardingDone(t.clientId);
    // entregas de produção entram na linha do tempo do cliente
    if (!t.parentId && ["VIDEO", "ARTE", "LANDING_PAGE", "GMN"].includes(t.type)) {
      await prisma.clientEvent.create({
        data: { clientId: t.clientId, type: "ENTREGA", title: t.title, source: "SYSTEM", createdBy: u.name, dedupeKey: `task-done:${t.id}` },
      }).catch(() => undefined);
    }
  }
}

export async function moveTask(id: string, status: string) {
  return wrap(() => applyStatus(id, status));
}

export async function toggleTimer(id: string) {
  return wrap(async () => {
    await actionUser();
    const t = await prisma.task.findUniqueOrThrow({ where: { id } });
    if (t.timerStartedAt) {
      await prisma.task.update({
        where: { id },
        data: { timerStartedAt: null, spentMin: t.spentMin + Math.round((Date.now() - t.timerStartedAt.getTime()) / 60000) },
      });
    } else {
      await prisma.task.update({ where: { id }, data: { timerStartedAt: new Date(), status: t.status === "A_FAZER" ? "FAZENDO" : t.status } });
    }
  });
}

export async function addTaskComment(taskId: string, body: string) {
  return wrap(async () => {
    const u = await actionUser();
    if (!body.trim()) throw new Error("Comentário vazio.");
    await prisma.taskComment.create({ data: { taskId, body: body.trim(), author: u.name } });
  });
}

export async function deleteTask(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.task.delete({ where: { id } });
  });
}

// ======================= CLIENTES =======================

export type ClientInput = {
  name: string;
  code?: string | null;
  aliases?: string[];
  segment?: string | null;
  city?: string | null;
  instagram?: string | null;
  site?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  color?: string | null;
  services?: string[];
  ownerId?: string | null;
  driveFolderUrl?: string | null;
  whatsappGroup?: string | null;
  notes?: string | null;
  status?: string;
  tools?: Prisma.InputJsonValue;
};

function clientData(i: Partial<ClientInput>): Prisma.ClientUncheckedUpdateInput {
  const out: Prisma.ClientUncheckedUpdateInput = {};
  if (i.name !== undefined) out.name = i.name.trim();
  if (i.code !== undefined) out.code = s(i.code)?.toUpperCase() ?? null;
  if (i.aliases !== undefined) out.aliases = i.aliases.map((a) => a.trim()).filter(Boolean);
  for (const k of ["segment", "city", "instagram", "site", "email", "whatsapp", "color", "driveFolderUrl", "whatsappGroup", "notes"] as const) {
    if (i[k] !== undefined) (out as Record<string, unknown>)[k] = s(i[k]);
  }
  if (i.services !== undefined) out.services = i.services;
  if (i.ownerId !== undefined) out.ownerId = i.ownerId || null;
  if (i.status !== undefined) out.status = i.status;
  if (i.tools !== undefined) out.tools = i.tools;
  return out;
}

/**
 * Cliente novo: cadastro + contrato + onboarding automático (tarefas do Manual de Processos,
 * cobranças e linha do tempo). Devolve o id para abrir a ficha.
 */
export async function createClientWithOnboarding(
  input: ClientInput & {
    startDate: string;
    contract?: { monthlyValue: number; months: number; billingDay: number; setupValue?: number | null; paymentMethod?: string | null } | null;
    adAccountId?: string | null;
    runOnboarding?: boolean;
    leadId?: string | null;
  }
) {
  return wrap(async () => {
    const u = await actionUser();
    if (!input.name?.trim()) throw new Error("Informe o nome do cliente.");
    const client = await prisma.client.create({
      data: { ...(clientData(input) as Prisma.ClientUncheckedCreateInput), name: input.name.trim(), status: "ONBOARDING" },
    });
    const start = d(input.startDate) ?? dayUTC(new Date().toISOString().slice(0, 10));
    if (input.contract && input.contract.monthlyValue > 0) {
      await prisma.contract.create({
        data: {
          clientId: client.id,
          title: "Mensalidade",
          services: input.services ?? [],
          monthlyValue: input.contract.monthlyValue,
          setupValue: input.contract.setupValue ?? null,
          months: input.contract.months,
          billingDay: input.contract.billingDay,
          paymentMethod: input.contract.paymentMethod ?? null,
          startDate: start,
        },
      });
      await generateInvoices(monthKey(start));
    }
    if (input.adAccountId) await prisma.adAccount.update({ where: { id: input.adAccountId }, data: { clientId: client.id } });
    if (input.leadId) {
      const lead = await prisma.lead.update({ where: { id: input.leadId }, data: { clientId: client.id, stage: "GANHO", wonAt: new Date() } });
      await prisma.clientEvent.create({
        data: { clientId: client.id, date: lead.createdAt, type: "MARCO", title: "Primeiro contato (lead)", description: `Canal: ${lead.channel}${lead.campaign ? ` · ${lead.campaign}` : ""}`, source: "SYSTEM" },
      });
    }
    if (input.runOnboarding !== false) {
      await generateOnboarding({ clientId: client.id, startDate: start, services: input.services ?? [], createdBy: u.name });
    }
    return client.id;
  });
}

export async function updateClient(id: string, patch: Partial<ClientInput>) {
  return wrap(async () => {
    const u = await actionUser();
    const before = await prisma.client.findUniqueOrThrow({ where: { id } });
    await prisma.client.update({ where: { id }, data: clientData(patch) });
    if (patch.status && patch.status !== before.status) {
      await prisma.clientEvent.create({
        data: { clientId: id, type: patch.status === "ENCERRADO" ? "ALERTA" : "MARCO", title: `Status: ${before.status} → ${patch.status}`, source: "SYSTEM", createdBy: u.name },
      });
    }
  });
}

export async function runClientOnboarding(id: string, startDate: string) {
  return wrap(async () => {
    const u = await actionUser();
    const c = await prisma.client.findUniqueOrThrow({ where: { id } });
    return generateOnboarding({ clientId: id, startDate: d(startDate)!, services: c.services, createdBy: u.name });
  });
}

export async function addClientEvent(clientId: string, ev: { type: string; title: string; description?: string; date?: string; link?: string }) {
  return wrap(async () => {
    const u = await actionUser();
    if (!ev.title?.trim()) throw new Error("Escreva o título do evento.");
    await prisma.clientEvent.create({
      data: {
        clientId,
        type: ev.type,
        title: ev.title.trim(),
        description: s(ev.description),
        link: s(ev.link),
        date: d(ev.date) ?? new Date(),
        createdBy: u.name,
      },
    });
  });
}

export async function deleteClientEvent(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.clientEvent.delete({ where: { id } });
  });
}

export async function upsertGoal(clientId: string, metric: string, target: number, direction: string, manualCurrent?: number | null) {
  return wrap(async () => {
    await actionUser();
    await prisma.clientGoal.upsert({
      where: { clientId_metric_period: { clientId, metric, period: "MENSAL" } },
      create: { clientId, metric, target, direction, manualCurrent: manualCurrent ?? null },
      update: { target, direction, manualCurrent: manualCurrent ?? null },
    });
  });
}

export async function deleteGoal(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.clientGoal.delete({ where: { id } });
  });
}

// ======================= COMERCIAL =======================

export type LeadInput = {
  name: string;
  company?: string | null;
  phone?: string | null;
  instagram?: string | null;
  segment?: string | null;
  city?: string | null;
  channel?: string;
  campaign?: string | null;
  offer?: string | null;
  stage?: string;
  value?: number | null;
  ownerId?: string | null;
  nextActionAt?: string | null;
  meetingAt?: string | null;
  notes?: string | null;
  lostReason?: string | null;
  // Pant
  mql?: boolean | null;
  revenueRange?: string | null;
  decisionMaker?: boolean | null;
  painPoint?: string | null;
  goal?: string | null;
  urgency?: string | null;
  icpFit?: boolean | null;
  awareness?: string | null;
  lossType?: string | null;
  spin?: Record<string, string> | null;
  confirmations?: Record<string, boolean> | null;
  showUp?: boolean | null;
  contractMonths?: number | null;
};

export async function createLead(input: LeadInput) {
  return wrap(async () => {
    const u = await actionUser();
    if (!input.name?.trim()) throw new Error("Informe o nome do lead.");
    if (input.stage === "PERDIDO" && !input.lossType) throw new Error("Escolha o tipo de perda antes de salvar como Perdido.");
    const lead = await prisma.lead.create({
      data: {
        name: input.name.trim(),
        company: s(input.company),
        phone: s(input.phone),
        instagram: s(input.instagram),
        segment: s(input.segment),
        city: s(input.city),
        channel: input.channel ?? "OUTRO",
        campaign: s(input.campaign),
        offer: s(input.offer),
        stage: input.stage ?? "NOVO",
        value: input.value ?? null,
        ownerId: input.ownerId || u.teamMemberId || null,
        nextActionAt: input.nextActionAt ? new Date(input.nextActionAt) : null,
        meetingAt: input.meetingAt ? dtBR(input.meetingAt) : null,
        notes: s(input.notes),
        mql: input.mql ?? null,
        icpFit: input.icpFit ?? null,
        decisionMaker: input.decisionMaker ?? null,
        revenueRange: s(input.revenueRange),
        painPoint: s(input.painPoint),
        goal: s(input.goal),
        urgency: s(input.urgency),
        awareness: s(input.awareness),
        spin: input.spin ?? undefined,
        confirmations: input.confirmations ?? undefined,
        lossType: s(input.lossType),
        lostReason: s(input.lostReason),
        lostAt: input.stage === "PERDIDO" ? new Date() : null,
        wonAt: input.stage === "GANHO" ? new Date() : null,
        showUp: input.showUp ?? null,
        contractMonths: input.contractMonths ?? null,
      },
    });
    await prisma.leadActivity.create({ data: { leadId: lead.id, type: "NOTA", body: "Lead cadastrado", createdBy: u.name } });
    return lead.id;
  });
}

export async function updateLead(id: string, patch: Partial<LeadInput>) {
  return wrap(async () => {
    const u = await actionUser();
    const before = await prisma.lead.findUniqueOrThrow({ where: { id } });
    const data: Prisma.LeadUncheckedUpdateInput = {};
    for (const k of ["company", "phone", "instagram", "segment", "city", "campaign", "offer", "notes", "lostReason", "revenueRange", "painPoint", "goal", "urgency", "awareness", "lossType"] as const) {
      if (patch[k] !== undefined) (data as Record<string, unknown>)[k] = s(patch[k]);
    }
    if (patch.name !== undefined) data.name = patch.name.trim();
    for (const k of ["mql", "decisionMaker", "icpFit", "showUp"] as const) if (patch[k] !== undefined) data[k] = patch[k];
    if (patch.contractMonths !== undefined) data.contractMonths = patch.contractMonths;
    if (patch.spin !== undefined) data.spin = patch.spin ?? Prisma.DbNull;
    if (patch.confirmations !== undefined) data.confirmations = patch.confirmations ?? Prisma.DbNull;
    if (patch.stage === "PERDIDO" && !patch.lossType && !before.lossType) throw new Error("Escolha o tipo de perda antes de mover para Perdido.");
    if (patch.channel !== undefined) data.channel = patch.channel;
    if (patch.value !== undefined) data.value = patch.value;
    if (patch.ownerId !== undefined) data.ownerId = patch.ownerId || null;
    if (patch.nextActionAt !== undefined) data.nextActionAt = patch.nextActionAt ? new Date(patch.nextActionAt) : null;
    if (patch.meetingAt !== undefined) data.meetingAt = patch.meetingAt ? dtBR(patch.meetingAt) : null;
    if (patch.stage !== undefined && patch.stage !== before.stage) {
      data.stage = patch.stage;
      if (patch.stage === "GANHO") data.wonAt = new Date();
      if (patch.stage === "PERDIDO") data.lostAt = new Date();
      await prisma.leadActivity.create({
        data: { leadId: id, type: "MUDANCA_ETAPA", body: `${before.stage} → ${patch.stage}`, createdBy: u.name },
      });
    }
    await prisma.lead.update({ where: { id }, data });
  });
}

export async function addLeadActivity(leadId: string, type: string, body: string) {
  return wrap(async () => {
    const u = await actionUser();
    await prisma.leadActivity.create({ data: { leadId, type, body, createdBy: u.name } });
  });
}

export async function linkLeadToClient(leadId: string, clientId: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.lead.update({ where: { id: leadId }, data: { clientId, stage: "GANHO", wonAt: new Date() } });
  });
}

// ======================= FINANCEIRO (somente ADMIN) =======================

export async function createTransaction(input: {
  date: string;
  type: "ENTRADA" | "SAIDA";
  category: string;
  description?: string;
  amount: number;
  accountId?: string | null;
  clientId?: string | null;
  teamMemberId?: string | null;
  isTransfer?: boolean;
}) {
  return wrap(async () => {
    await actionUser("ADMIN");
    if (!(input.amount > 0)) throw new Error("Valor precisa ser maior que zero.");
    await prisma.transaction.create({
      data: {
        date: d(input.date)!,
        type: input.type,
        category: input.category,
        description: s(input.description),
        amount: input.amount,
        accountId: input.accountId || null,
        clientId: input.clientId || null,
        teamMemberId: input.teamMemberId || null,
        isTransfer: !!input.isTransfer,
      },
    });
  });
}

export async function deleteTransaction(id: string) {
  return wrap(async () => {
    await actionUser("ADMIN");
    await prisma.transaction.delete({ where: { id } });
  });
}

/** Dar baixa numa cobrança: marca paga e lança a entrada no caixa. */
export async function payInvoice(id: string, opts: { date: string; amount: number; accountId: string | null }) {
  return wrap(async () => {
    const u = await actionUser("ADMIN");
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id }, include: { client: true } });
    await prisma.invoice.update({ where: { id }, data: { status: "PAGO", paidAt: d(opts.date), paidAmount: opts.amount } });
    await prisma.transaction.create({
      data: {
        date: d(opts.date)!,
        type: "ENTRADA",
        category: "Mensalidade de cliente",
        description: `${inv.client.name} · ${inv.competence}`,
        amount: opts.amount,
        accountId: opts.accountId,
        clientId: inv.clientId,
        invoiceId: inv.id,
      },
    });
    await prisma.clientEvent.create({
      data: { clientId: inv.clientId, type: "FINANCEIRO", title: `Pagamento recebido (${inv.competence})`, source: "SYSTEM", createdBy: u.name },
    });
  });
}

export async function setInvoiceStatus(id: string, status: string) {
  return wrap(async () => {
    await actionUser("ADMIN");
    await prisma.invoice.update({ where: { id }, data: { status } });
  });
}

export async function createInvoice(input: { clientId: string; amount: number; dueDate: string; description?: string }) {
  return wrap(async () => {
    await actionUser("ADMIN");
    await prisma.invoice.create({
      data: { clientId: input.clientId, amount: input.amount, dueDate: d(input.dueDate)!, competence: input.dueDate.slice(0, 7), description: s(input.description) },
    });
  });
}

export async function upsertContract(input: {
  id?: string;
  clientId: string;
  title?: string;
  services: string[];
  monthlyValue: number;
  setupValue?: number | null;
  startDate: string;
  months: number;
  billingDay: number;
  paymentMethod?: string | null;
  status?: string;
  fileUrl?: string | null;
}) {
  return wrap(async () => {
    const u = await actionUser("ADMIN");
    const data = {
      clientId: input.clientId,
      title: s(input.title) ?? "Mensalidade",
      services: input.services,
      monthlyValue: input.monthlyValue,
      setupValue: input.setupValue ?? null,
      startDate: d(input.startDate)!,
      months: input.months,
      billingDay: input.billingDay,
      paymentMethod: s(input.paymentMethod),
      status: input.status ?? "ATIVO",
      fileUrl: s(input.fileUrl),
    };
    if (input.id) await prisma.contract.update({ where: { id: input.id }, data });
    else {
      await prisma.contract.create({ data });
      await prisma.clientEvent.create({
        data: { clientId: input.clientId, type: "CONTRATO", title: `Contrato registrado: R$ ${input.monthlyValue}/mês por ${input.months} meses`, source: "SYSTEM", createdBy: u.name },
      });
    }
    await generateInvoices(monthKey());
  });
}

export async function upsertFinAccount(input: { id?: string; name: string; type: string; openingBalance: number }) {
  return wrap(async () => {
    await actionUser("ADMIN");
    const data = { name: input.name.trim(), type: input.type, openingBalance: input.openingBalance };
    if (input.id) await prisma.finAccount.update({ where: { id: input.id }, data });
    else await prisma.finAccount.create({ data });
  });
}

// ======================= EQUIPE / CONFIG =======================

export async function upsertTeamMember(input: {
  id?: string;
  name: string;
  nickname?: string | null;
  email?: string | null;
  role: string;
  weeklyCapacityHours: number;
  color?: string | null;
  active?: boolean;
  monthlyCost?: number | null;
  asanaGid?: string | null;
}) {
  return wrap(async () => {
    await actionUser("ADMIN");
    const data = {
      name: input.name.trim(),
      nickname: s(input.nickname),
      email: s(input.email),
      role: input.role,
      weeklyCapacityHours: input.weeklyCapacityHours,
      color: s(input.color),
      active: input.active ?? true,
      monthlyCost: input.monthlyCost ?? null,
      asanaGid: s(input.asanaGid),
    };
    if (input.id) await prisma.teamMember.update({ where: { id: input.id }, data });
    else await prisma.teamMember.create({ data });
  });
}

export async function setFunctionAssignment(funcao: string, teamMemberId: string | null) {
  return wrap(async () => {
    await actionUser("ADMIN");
    await prisma.functionAssignment.upsert({ where: { funcao }, create: { funcao, teamMemberId }, update: { teamMemberId } });
  });
}

export async function upsertMemberGoal(teamMemberId: string, type: string, monthlyTarget: number) {
  return wrap(async () => {
    await actionUser("ADMIN");
    if (monthlyTarget <= 0) {
      await prisma.memberGoal.deleteMany({ where: { teamMemberId, type } });
      return;
    }
    await prisma.memberGoal.upsert({
      where: { teamMemberId_type: { teamMemberId, type } },
      create: { teamMemberId, type, monthlyTarget },
      update: { monthlyTarget },
    });
  });
}

/** Cria/atualiza o login individual de uma pessoa da equipe. */
export async function setMemberLogin(teamMemberId: string, email: string, password: string, role: "ADMIN" | "TEAM") {
  return wrap(async () => {
    await actionUser("ADMIN");
    if (password.length < 6) throw new Error("Senha precisa ter 6+ caracteres.");
    const m = await prisma.teamMember.findUniqueOrThrow({ where: { id: teamMemberId } });
    const hash = await bcrypt.hash(password, 10);
    const existing = await prisma.user.findUnique({ where: { teamMemberId } });
    const mail = email.trim().toLowerCase();
    if (existing) await prisma.user.update({ where: { id: existing.id }, data: { email: mail, password: hash, role, name: m.name } });
    else await prisma.user.create({ data: { email: mail, password: hash, role, name: m.name, teamMemberId } });
  });
}

export async function updateAdAccount(
  id: string,
  patch: { clientId?: string | null; isAgency?: boolean; datasetId?: string | null; paymentType?: string | null; balanceRef?: number | null; active?: boolean; name?: string }
) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.AdAccountUncheckedUpdateInput = {};
    if (patch.clientId !== undefined) data.clientId = patch.clientId || null;
    if (patch.isAgency !== undefined) data.isAgency = patch.isAgency;
    if (patch.datasetId !== undefined) data.datasetId = s(patch.datasetId);
    if (patch.paymentType !== undefined) data.paymentType = s(patch.paymentType);
    if (patch.balanceRef !== undefined) {
      data.balanceRef = patch.balanceRef;
      data.balanceRefAt = new Date();
    }
    if (patch.active !== undefined) data.active = patch.active;
    if (patch.name !== undefined) data.name = patch.name;
    await prisma.adAccount.update({ where: { id }, data });
    if (patch.clientId) {
      await prisma.metric.updateMany({ where: { source: "META_ADS", accountId: id }, data: { clientId: patch.clientId } });
    }
  });
}

export async function addAdAccount(id: string, name: string) {
  return wrap(async () => {
    await actionUser();
    const clean = id.replace(/^act_/, "").trim();
    await prisma.adAccount.upsert({ where: { id: clean }, create: { id: clean, name: name.trim() || clean }, update: { name: name.trim() || clean } });
  });
}

export async function syncNow(days = 7, onlyMetrics = false) {
  return wrap(async () => {
    await actionUser();
    const r = await runSync("MANUAL", { days: onlyMetrics ? 2 : days, onlyMetrics });
    return r.status;
  });
}

// ======================= LEITURA (modal de tarefa) =======================

export type TaskDTO = {
  id: string;
  title: string;
  description: string | null;
  clientId: string | null;
  clientName: string | null;
  assigneeId: string | null;
  type: string;
  status: string;
  priority: string;
  dueDate: string | null;
  startDate: string | null;
  estimateMin: number | null;
  spentMin: number;
  timerStartedAt: string | null;
  completedAt: string | null;
  processId: string | null;
  parentId: string | null;
  source: string;
  links: { label: string; url: string }[];
  subtaskTotal: number;
  subtaskDone: number;
  commentCount: number;
};

export async function getTaskDetail(id: string) {
  await actionUser();
  const t = await prisma.task.findUniqueOrThrow({
    where: { id },
    include: {
      client: { select: { name: true } },
      subtasks: { orderBy: [{ order: "asc" }, { createdAt: "asc" }], include: { client: { select: { name: true } }, _count: { select: { subtasks: true, comments: true } } } },
      comments: { orderBy: { createdAt: "asc" } },
      parent: { select: { id: true, title: true } },
    },
  });
  return {
    task: toDTO(t),
    parent: t.parent,
    subtasks: t.subtasks.map((s) => toDTO(s)),
    comments: t.comments.map((c) => ({ id: c.id, author: c.author, body: c.body, createdAt: c.createdAt.toISOString() })),
  };
}

function toDTO(t: {
  id: string; title: string; description: string | null; clientId: string | null; client?: { name: string } | null; assigneeId: string | null;
  type: string; status: string; priority: string; dueDate: Date | null; startDate: Date | null; estimateMin: number | null; spentMin: number;
  timerStartedAt: Date | null; completedAt: Date | null; processId: string | null; parentId: string | null; source: string; links: unknown;
}): TaskDTO {
  return {
    id: t.id, title: t.title, description: t.description, clientId: t.clientId, clientName: t.client?.name ?? null, assigneeId: t.assigneeId,
    type: t.type, status: t.status, priority: t.priority,
    dueDate: t.dueDate?.toISOString().slice(0, 10) ?? null, startDate: t.startDate?.toISOString().slice(0, 10) ?? null,
    estimateMin: t.estimateMin, spentMin: t.spentMin, timerStartedAt: t.timerStartedAt?.toISOString() ?? null,
    completedAt: t.completedAt?.toISOString() ?? null, processId: t.processId, parentId: t.parentId, source: t.source,
    links: Array.isArray(t.links) ? (t.links as { label: string; url: string }[]) : [],
    subtaskTotal: 0, subtaskDone: 0, commentCount: 0,
  };
}

/** Liga o cliente à conta do Instagram (@ ou id numérico da Graph API). */
export async function setClientInstagram(clientId: string, input: { instagram?: string | null; igUserId?: string | null }) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.ClientUpdateInput = {};
    if (input.instagram !== undefined) data.instagram = input.instagram ? "@" + input.instagram.trim().replace(/^@/, "").replace(/\/+$/, "").split("/").pop() : null;
    if (input.igUserId !== undefined) data.igUserId = input.igUserId?.trim() || null;
    await prisma.client.update({ where: { id: clientId }, data });
  });
}
