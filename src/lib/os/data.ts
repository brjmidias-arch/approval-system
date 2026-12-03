import { prisma } from "@/lib/prisma";
import { fmtDateTime } from "./format";

/** Listas usadas nos formulários (selects). */
export async function lookups() {
  const [members, clients] = await Promise.all([
    prisma.teamMember.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, nickname: true, color: true, role: true } }),
    prisma.client.findMany({
      where: { status: { not: "ENCERRADO" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
    }),
  ]);
  return {
    members: members.map((m) => ({ id: m.id, name: m.nickname || m.name, color: m.color, role: m.role })),
    clients: clients.map((c) => ({ id: c.id, name: c.name, code: c.code })),
  };
}
export type Lookups = Awaited<ReturnType<typeof lookups>>;

export async function lastSync(): Promise<string | null> {
  const r = await prisma.syncRun.findFirst({ where: { finishedAt: { not: null } }, orderBy: { startedAt: "desc" } });
  return r ? `${fmtDateTime(r.finishedAt)} (${r.status.toLowerCase()})` : null;
}
