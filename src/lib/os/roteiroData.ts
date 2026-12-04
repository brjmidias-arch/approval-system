import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

export type ScriptDTO = {
  id: string;
  clientId: string;
  clientName: string;
  clientCode: string | null;
  clientColor: string | null;
  month: string;
  type: string;
  format: string | null;
  editorialLine: string | null;
  title: string | null;
  content: string | null;
  caption: string | null;
  referenceUrl: string | null;
  driveUrl: string | null;
  coverUrl: string | null;
  stage: string;
  stageNote: string | null;
  scriptDeadline: string | null;
  plannedDate: string | null;
  postDate: string | null;
  postTime: string | null;
  ownerId: string | null;
  order: number;
  taskCount: number;
  commentCount: number;
};

export type ClientEditorial = {
  id: string;
  name: string;
  code: string | null;
  color: string | null;
  city: string | null;
  segment: string | null;
  audience: string | null;
  toneOfVoice: string | null;
  procedures: string[];
  promptBase: string | null;
  editorialLines: string[];
  postsPerWeek: number;
};

const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : null);

export async function loadScripts(where: Prisma.ScriptWhereInput): Promise<ScriptDTO[]> {
  const rows = await prisma.script.findMany({
    where,
    include: { client: { select: { name: true, code: true, color: true } }, _count: { select: { tasks: true, comments: true } } },
    orderBy: [{ month: "asc" }, { order: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((s) => ({
    id: s.id, clientId: s.clientId, clientName: s.client.name, clientCode: s.client.code, clientColor: s.client.color,
    month: s.month, type: s.type, format: s.format, editorialLine: s.editorialLine, title: s.title, content: s.content,
    caption: s.caption, referenceUrl: s.referenceUrl, driveUrl: s.driveUrl, coverUrl: s.coverUrl, stage: s.stage, stageNote: s.stageNote,
    scriptDeadline: d(s.scriptDeadline), plannedDate: d(s.plannedDate), postDate: d(s.postDate), postTime: s.postTime,
    ownerId: s.ownerId, order: s.order, taskCount: s._count.tasks, commentCount: s._count.comments,
  }));
}

export async function loadEditorialClients(ids?: string[]): Promise<ClientEditorial[]> {
  const rows = await prisma.client.findMany({
    where: ids ? { id: { in: ids } } : { status: { in: ["ATIVO", "ONBOARDING", "PAUSADO"] } },
    orderBy: { name: "asc" },
  });
  return rows.map((c) => ({
    id: c.id, name: c.name, code: c.code, color: c.color, city: c.city, segment: c.segment, audience: c.audience,
    toneOfVoice: c.toneOfVoice, procedures: c.procedures, promptBase: c.promptBase, editorialLines: c.editorialLines, postsPerWeek: c.postsPerWeek,
  }));
}
