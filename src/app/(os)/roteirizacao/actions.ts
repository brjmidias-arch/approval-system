"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { actionUser } from "@/lib/os/session";
import { functionMap } from "@/lib/os/onboarding";
import { todayKey } from "@/lib/os/format";
import { defaultScriptDeadline, distributeDates, effectiveDate, monthsFrom, STAGE, STAGE_ORDER, type StageKey } from "@/lib/os/roteiro";

type Res<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
async function wrap<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (e) {
    console.error("[roteirizacao]", e);
    return { ok: false, error: (e as Error).message || "Erro inesperado" };
  }
}
const day = (v: string | null | undefined) => (v ? new Date(v.slice(0, 10) + "T00:00:00.000Z") : null);
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

// ======================= PERFIL EDITORIAL DO CLIENTE =======================

export async function saveEditorialProfile(
  clientId: string,
  input: {
    audience?: string | null;
    toneOfVoice?: string | null;
    editorialLines?: string[];
    procedures?: string[];
    promptBase?: string | null;
    scriptsPerMonth?: number;
    postsPerWeek?: number;
    scriptDeadlineDay?: number;
    instagram?: string | null;
    segment?: string | null;
    city?: string | null;
  }
) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.ClientUncheckedUpdateInput = {};
    for (const k of ["audience", "toneOfVoice", "promptBase", "instagram", "segment", "city"] as const) if (input[k] !== undefined) data[k] = txt(input[k]);
    if (input.editorialLines) data.editorialLines = input.editorialLines.map((s) => s.trim()).filter(Boolean);
    if (input.procedures) data.procedures = input.procedures.map((s) => s.trim()).filter(Boolean);
    if (input.scriptsPerMonth) data.scriptsPerMonth = input.scriptsPerMonth;
    if (input.postsPerWeek) data.postsPerWeek = input.postsPerWeek;
    if (input.scriptDeadlineDay) data.scriptDeadlineDay = input.scriptDeadlineDay;
    await prisma.client.update({ where: { id: clientId }, data });
  });
}

// ======================= PERÍODOS =======================

/** Cria períodos para N meses a partir de um mês (pula os que já existem). */
export async function createPeriods(clientId: string, input: { startMonth: string; months: number; scriptsTarget: number; deadlineDay: number; hasVideo: boolean; hasArt: boolean }) {
  return wrap(async () => {
    await actionUser();
    const months = monthsFrom(input.startMonth, Math.max(1, Math.min(24, input.months)));
    const existing = new Set((await prisma.editorialPeriod.findMany({ where: { clientId, month: { in: months } }, select: { month: true } })).map((p) => p.month));
    const toCreate = months.filter((m) => !existing.has(m));
    if (toCreate.length)
      await prisma.editorialPeriod.createMany({
        data: toCreate.map((m) => ({
          clientId,
          month: m,
          scriptsTarget: input.scriptsTarget,
          hasVideo: input.hasVideo,
          hasArt: input.hasArt,
          scriptDeadline: day(defaultScriptDeadline(m, input.deadlineDay)),
        })),
      });
    return { created: toCreate.length, skipped: months.length - toCreate.length };
  });
}

export async function updatePeriod(
  id: string,
  patch: { title?: string | null; scriptsTarget?: number; scriptDeadline?: string | null; productionDeadline?: string | null; hasVideo?: boolean; hasArt?: boolean; okOverride?: boolean; calendarOk?: boolean; captureStatus?: string; captureDate?: string | null; briefing?: string | null }
) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.EditorialPeriodUpdateInput = {};
    if (patch.title !== undefined) data.title = txt(patch.title);
    if (patch.briefing !== undefined) data.briefing = txt(patch.briefing);
    if (patch.scriptsTarget !== undefined) data.scriptsTarget = patch.scriptsTarget;
    if (patch.scriptDeadline !== undefined) data.scriptDeadline = day(patch.scriptDeadline);
    if (patch.productionDeadline !== undefined) data.productionDeadline = day(patch.productionDeadline);
    if (patch.captureDate !== undefined) data.captureDate = day(patch.captureDate);
    for (const k of ["hasVideo", "hasArt", "okOverride", "calendarOk"] as const) if (patch[k] !== undefined) data[k] = patch[k];
    if (patch.captureStatus !== undefined) data.captureStatus = patch.captureStatus;
    await prisma.editorialPeriod.update({ where: { id }, data });
  });
}

export async function deletePeriod(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.editorialPeriod.delete({ where: { id } });
  });
}

// ======================= ROTEIROS =======================

export type ScriptInput = {
  clientId: string;
  month: string;
  type?: string;
  format?: string | null;
  editorialLine?: string | null;
  title?: string | null;
  content?: string | null;
  caption?: string | null;
  referenceUrl?: string | null;
  driveUrl?: string | null;
  coverUrl?: string | null;
  stage?: string;
  stageNote?: string | null;
  scriptDeadline?: string | null;
  plannedDate?: string | null;
  postDate?: string | null;
  postTime?: string | null;
  ownerId?: string | null;
};

const LOCKED_FIELDS = ["plannedDate", "postDate", "content", "type", "month"] as const;

/** Regra BRJ: concluído vale a data de postagem, e a previsão fica igual a ela. */
function concludedRules(stage: string | undefined, postDate: Date | null | undefined, data: Prisma.ScriptUncheckedUpdateInput) {
  if (stage === "CONCLUIDO") {
    data.completedAt = new Date();
    if (postDate) data.plannedDate = postDate;
  }
}

export async function createScript(input: ScriptInput) {
  return wrap(async () => {
    const u = await actionUser();
    if (!input.clientId || !input.month) throw new Error("Cliente e mês são obrigatórios.");
    const period = await prisma.editorialPeriod.findUnique({ where: { clientId_month: { clientId: input.clientId, month: input.month } } });
    const last = await prisma.script.aggregate({ where: { clientId: input.clientId, month: input.month }, _max: { order: true } });
    const postDate = day(input.postDate);
    const s = await prisma.script.create({
      data: {
        clientId: input.clientId,
        month: input.month,
        type: input.type === "ARTE" ? "ARTE" : "VIDEO",
        format: input.format ?? (input.type === "ARTE" ? "CARROSSEL" : "REELS"),
        editorialLine: txt(input.editorialLine),
        title: txt(input.title),
        content: input.content ?? null,
        caption: txt(input.caption),
        referenceUrl: txt(input.referenceUrl),
        driveUrl: txt(input.driveUrl),
        coverUrl: txt(input.coverUrl),
        stage: input.stage ?? "ROTEIRIZACAO",
        stageNote: txt(input.stageNote),
        scriptDeadline: day(input.scriptDeadline) ?? period?.scriptDeadline ?? null,
        plannedDate: input.stage === "CONCLUIDO" && postDate ? postDate : day(input.plannedDate),
        postDate,
        postTime: txt(input.postTime),
        ownerId: input.ownerId || null,
        order: (last._max.order ?? 0) + 1,
        createdBy: u.name,
        completedAt: input.stage === "CONCLUIDO" ? new Date() : null,
      },
    });
    return s.id;
  });
}

export async function updateScript(id: string, patch: Partial<ScriptInput> & { reopen?: boolean }) {
  return wrap(async () => {
    await actionUser();
    const cur = await prisma.script.findUniqueOrThrow({ where: { id } });
    // Post concluído não muda mais (nem data), a não ser que seja reaberto de propósito.
    if (cur.stage === "CONCLUIDO" && !patch.reopen && !(patch.stage && patch.stage !== "CONCLUIDO")) {
      const touched = LOCKED_FIELDS.filter((k) => patch[k] !== undefined && String(patch[k] ?? "") !== String((cur as Record<string, unknown>)[k] ?? "").slice(0, 10));
      if (touched.some((k) => k === "plannedDate" || k === "postDate" || k === "month"))
        throw new Error("Post concluído não pode mudar de data. Use “Reabrir” se precisar.");
    }
    const data: Prisma.ScriptUncheckedUpdateInput = {};
    for (const k of ["editorialLine", "title", "caption", "referenceUrl", "driveUrl", "coverUrl", "stageNote", "postTime", "format"] as const)
      if (patch[k] !== undefined) (data as Record<string, unknown>)[k] = txt(patch[k]);
    if (patch.content !== undefined) data.content = patch.content;
    if (patch.type !== undefined) data.type = patch.type === "ARTE" ? "ARTE" : "VIDEO";
    if (patch.month !== undefined) data.month = patch.month;
    if (patch.ownerId !== undefined) data.ownerId = patch.ownerId || null;
    if (patch.scriptDeadline !== undefined) data.scriptDeadline = day(patch.scriptDeadline);
    if (patch.plannedDate !== undefined) data.plannedDate = day(patch.plannedDate);
    if (patch.postDate !== undefined) data.postDate = day(patch.postDate);
    if (patch.stage !== undefined && patch.stage !== cur.stage) {
      data.stage = patch.stage;
      if (patch.stage !== "CONCLUIDO") data.completedAt = null;
      if (patch.stage !== "AJUSTE" && cur.stage === "AJUSTE" && patch.stageNote === undefined) data.stageNote = null;
    }
    const finalStage = (data.stage as string | undefined) ?? cur.stage;
    const finalPost = patch.postDate !== undefined ? day(patch.postDate) : cur.postDate;
    if (finalStage === "CONCLUIDO") concludedRules("CONCLUIDO", finalPost, data);
    if (cur.stage === "CONCLUIDO" && finalStage === "CONCLUIDO") delete data.completedAt;
    await prisma.script.update({ where: { id }, data });
  });
}

export async function moveScriptStage(id: string, stage: StageKey) {
  return updateScript(id, { stage, reopen: true });
}

export async function deleteScript(id: string) {
  return wrap(async () => {
    await actionUser();
    await prisma.script.delete({ where: { id } });
  });
}

export async function copyScriptToMonth(id: string, month: string, move: boolean) {
  return wrap(async () => {
    const u = await actionUser();
    const s = await prisma.script.findUniqueOrThrow({ where: { id } });
    if (move) {
      if (s.stage === "CONCLUIDO") throw new Error("Post concluído não muda de mês.");
      await prisma.script.update({ where: { id }, data: { month, plannedDate: null } });
      return id;
    }
    const c = await prisma.script.create({
      data: {
        clientId: s.clientId, month, type: s.type, format: s.format, editorialLine: s.editorialLine, title: s.title,
        content: s.content, caption: s.caption, referenceUrl: s.referenceUrl, stage: "ROTEIRIZACAO", createdBy: u.name,
      },
    });
    return c.id;
  });
}

export async function addScriptComment(scriptId: string, body: string) {
  return wrap(async () => {
    const u = await actionUser();
    if (!body.trim()) throw new Error("Comentário vazio.");
    await prisma.scriptComment.create({ data: { scriptId, body: body.trim(), author: u.name } });
  });
}

export async function bulkUpdateScripts(ids: string[], patch: { stage?: string; scriptDeadline?: string | null; ownerId?: string | null }) {
  return wrap(async () => {
    await actionUser();
    const data: Prisma.ScriptUncheckedUpdateManyInput = {};
    if (patch.stage) data.stage = patch.stage;
    if (patch.scriptDeadline !== undefined) data.scriptDeadline = day(patch.scriptDeadline);
    if (patch.ownerId !== undefined) data.ownerId = patch.ownerId || null;
    // não mexe em concluídos
    const r = await prisma.script.updateMany({ where: { id: { in: ids }, stage: { not: "CONCLUIDO" } }, data });
    return r.count;
  });
}

// ======================= DISTRIBUIÇÃO DE PREVISÕES =======================

export async function previewDistribution(clientId: string, startFrom?: string | null) {
  await actionUser();
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { postsPerWeek: true } });
  const all = await prisma.script.findMany({ where: { clientId }, select: { id: true, type: true, title: true, plannedDate: true, postDate: true, month: true } });
  const pending = all.filter((s) => !s.plannedDate && !s.postDate);
  const occupied = all.flatMap((s) => {
    const d = effectiveDate(s);
    return d ? [{ date: d, type: s.type }] : [];
  });
  const proposals = distributeDates({ pending, occupied, postsPerWeek: client.postsPerWeek, startFrom, today: todayKey() });
  return proposals.map((p) => {
    const s = pending.find((x) => x.id === p.id)!;
    return { ...p, title: s.title, type: s.type, month: s.month };
  });
}

export async function applyDistribution(items: { id: string; date: string }[]) {
  return wrap(async () => {
    await actionUser();
    for (const it of items) {
      await prisma.script.updateMany({ where: { id: it.id, plannedDate: null, postDate: null }, data: { plannedDate: day(it.date) } });
    }
    return items.length;
  });
}

// ======================= PRODUÇÃO (liga com a esteira) =======================

/**
 * Manda o roteiro aprovado para produção: cria as tarefas na esteira já com o roteiro na descrição
 * (vídeo: captação, se o mês tiver captação, + edição; arte: design) e move o roteiro de etapa.
 */
export async function sendToProduction(scriptId: string, opts: { assigneeId?: string | null; dueDate?: string | null; withCapture?: boolean }) {
  return wrap(async () => {
    const u = await actionUser();
    const s = await prisma.script.findUniqueOrThrow({ where: { id: scriptId }, include: { client: true, tasks: { select: { id: true } } } });
    if (s.tasks.length) throw new Error("Este roteiro já tem tarefa na esteira.");
    const fmap = await functionMap();
    const date = effectiveDate(s);
    const due = day(opts.dueDate) ?? (date ? new Date(new Date(date + "T00:00:00Z").getTime() - 3 * 86400000) : null);
    const desc = [
      s.title && `Tema: ${s.title}`,
      s.editorialLine && `Linha editorial: ${s.editorialLine}`,
      date && `Previsão de postagem: ${date.slice(8)}/${date.slice(5, 7)}`,
      s.referenceUrl && `Referência: ${s.referenceUrl}`,
      "",
      s.content ?? "",
      s.caption ? `\n## Legenda\n${s.caption}` : "",
    ].filter((x): x is string => typeof x === "string").join("\n");
    const links = [
      ...(s.driveUrl ? [{ label: "Drive", url: s.driveUrl }] : []),
      ...(s.referenceUrl ? [{ label: "Referência", url: s.referenceUrl }] : []),
    ];
    const tag = s.client.code ? `[${s.client.code}] ` : "";
    const name = `${tag}${s.type === "ARTE" ? "Arte" : "Reels"}: ${s.title ?? "sem título"}`;
    let stage: StageKey = "PRODUCAO";
    if (s.type !== "ARTE" && opts.withCapture) {
      await prisma.task.create({
        data: {
          title: `${tag}Captação: ${s.title ?? "sem título"}`, description: desc, clientId: s.clientId, scriptId, type: "CAPTACAO",
          assigneeId: fmap["Direção"] ?? null, dueDate: due, estimateMin: 60, links, source: "MANUAL", createdBy: u.name, processId: "P08",
        },
      });
      stage = "CAPTACAO";
    }
    await prisma.task.create({
      data: {
        title: name, description: desc, clientId: s.clientId, scriptId, type: s.type === "ARTE" ? "ARTE" : "VIDEO",
        assigneeId: opts.assigneeId || fmap[s.type === "ARTE" ? "Designer" : "Editor(a) de Vídeo"] || null,
        dueDate: due, estimateMin: s.type === "ARTE" ? 83 : 88, links, source: "MANUAL", createdBy: u.name, processId: s.type === "ARTE" ? "P10" : "P09",
      },
    });
    if (STAGE_ORDER[s.stage as StageKey] < STAGE_ORDER[stage]) {
      await prisma.script.update({ where: { id: scriptId }, data: { stage } });
      return stage as string;
    }
    return s.stage;
  });
}

// ======================= LEITURA (editor) =======================

export async function getScriptDetail(id: string) {
  await actionUser();
  const s = await prisma.script.findUniqueOrThrow({
    where: { id },
    include: {
      comments: { orderBy: { createdAt: "asc" } },
      tasks: { select: { id: true, title: true, status: true, assignee: { select: { name: true, nickname: true } }, dueDate: true } },
    },
  });
  const items = await prisma.contentItem.findMany({
    where: { roteiroConteudoId: id },
    select: { id: true, status: true, campaignId: true, scheduledDate: true },
    take: 5,
  });
  return {
    comments: s.comments.map((c) => ({ id: c.id, author: c.author, body: c.body, createdAt: c.createdAt.toISOString() })),
    tasks: s.tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, who: t.assignee?.nickname || t.assignee?.name || null, due: t.dueDate?.toISOString().slice(0, 10) ?? null })),
    approval: items.map((i) => ({ id: i.id, status: i.status, campaignId: i.campaignId })),
  };
}

/** Mensagem de cobrança dos roteiros atrasados, agrupada por responsável (para colar no grupo). */
export async function buildChargeMessage() {
  await actionUser();
  const today = new Date(todayKey() + "T00:00:00.000Z");
  const late = await prisma.script.findMany({
    where: { stage: { in: ["PRE_ROTEIRO", "ROTEIRIZACAO"] }, scriptDeadline: { lt: today } },
    include: { client: { select: { name: true } }, owner: { select: { name: true, nickname: true } } },
    orderBy: { scriptDeadline: "asc" },
  });
  if (!late.length) return "Nenhum roteiro atrasado. 👏";
  const by: Record<string, typeof late> = {};
  for (const s of late) (by[s.owner?.nickname || s.owner?.name || "Sem responsável"] ??= []).push(s);
  const d = (x: Date | null) => (x ? `${x.toISOString().slice(8, 10)}/${x.toISOString().slice(5, 7)}` : "");
  return [
    `*Roteiros atrasados · ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}*`,
    ...Object.entries(by).map(([who, list]) => `\n*${who}*\n${list.map((s) => `• ${s.client.name}: ${s.title ?? "sem título"} (prazo ${d(s.scriptDeadline)})`).join("\n")}`),
  ].join("\n");
}
