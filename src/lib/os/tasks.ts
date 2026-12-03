import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import type { TaskDTO } from "@/app/(os)/actions";

/** Tarefas serializadas para os componentes de cliente (esteira, ficha do cliente). */
export async function loadTasks(where: Prisma.TaskWhereInput, take = 600): Promise<TaskDTO[]> {
  const rows = await prisma.task.findMany({
    where,
    include: {
      client: { select: { name: true } },
      subtasks: { select: { status: true } },
      _count: { select: { comments: true } },
    },
    orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { order: "asc" }, { createdAt: "asc" }],
    take,
  });
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    clientId: t.clientId,
    clientName: t.client?.name ?? null,
    assigneeId: t.assigneeId,
    type: t.type,
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate?.toISOString().slice(0, 10) ?? null,
    startDate: t.startDate?.toISOString().slice(0, 10) ?? null,
    estimateMin: t.estimateMin,
    spentMin: t.spentMin,
    timerStartedAt: t.timerStartedAt?.toISOString() ?? null,
    completedAt: t.completedAt?.toISOString() ?? null,
    processId: t.processId,
    parentId: t.parentId,
    source: t.source,
    links: Array.isArray(t.links) ? (t.links as { label: string; url: string }[]) : [],
    subtaskTotal: t.subtasks.length,
    subtaskDone: t.subtasks.filter((s) => s.status === "CONCLUIDO").length,
    commentCount: t._count.comments,
  }));
}
