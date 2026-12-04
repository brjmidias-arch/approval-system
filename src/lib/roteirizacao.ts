import { prisma } from "@/lib/prisma";
import { legacyLabel, stageFromLabel } from "@/lib/os/roteiro";

// Roteirização agora vive DENTRO deste sistema (tabela Script do BRJ OS), no mesmo banco.
// Mantém a mesma interface que o Sistema de Aprovação usava quando falava com o Supabase
// do BRJ Operacional, então nada no fluxo de aprovação precisa mudar.
// `status` = etapa do roteiro no texto antigo (ex.: "Revisão Interna", "Concluído").

export type RotConteudo = {
  id: string;
  tipo: string | null;
  titulo: string | null;
  legenda: string | null;
  status: string | null;
  previsao_postagem: string | null;
};

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

function toConteudo(s: { id: string; type: string; title: string | null; caption: string | null; stage: string; plannedDate: Date | null; postDate: Date | null }): RotConteudo {
  return {
    id: s.id,
    tipo: s.type === "ARTE" ? "arte" : "video",
    titulo: s.title,
    legenda: s.caption,
    status: legacyLabel(s.stage, s.type),
    previsao_postagem: ymd(s.plannedDate ?? s.postDate),
  };
}

/** Clientes (para vincular ao cliente do aprovação). O id é o próprio id do cliente. */
export async function listClientesRot(): Promise<{ id: string; nome: string }[]> {
  const rows = await prisma.client.findMany({ where: { status: { not: "ENCERRADO" } }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return rows.map((c) => ({ id: c.id, nome: c.name }));
}

/** Aceita o id do cliente ou o id antigo do BRJ Operacional (roteiroClienteId). */
async function resolveClientId(rotClienteId: string): Promise<string | null> {
  const c = await prisma.client.findFirst({ where: { OR: [{ id: rotClienteId }, { roteiroClienteId: rotClienteId }] }, select: { id: true } });
  return c?.id ?? null;
}

/** Roteiros não concluídos de um cliente. */
export async function listConteudosDoCliente(rotClienteId: string): Promise<RotConteudo[]> {
  const clientId = await resolveClientId(rotClienteId);
  if (!clientId) return [];
  const rows = await prisma.script.findMany({
    where: { clientId, stage: { not: "CONCLUIDO" } },
    orderBy: [{ month: "desc" }, { order: "asc" }],
  });
  return rows.map(toConteudo);
}

/** Previsão de postagem de vários roteiros: { scriptId: "YYYY-MM-DD"|null }. */
export async function getPrevisaoByIds(ids: string[]): Promise<Record<string, string | null>> {
  const uniq = Array.from(new Set(ids));
  if (uniq.length === 0) return {};
  const rows = await prisma.script.findMany({ where: { id: { in: uniq } }, select: { id: true, plannedDate: true, postDate: true } });
  return Object.fromEntries(rows.map((r) => [r.id, ymd(r.plannedDate ?? r.postDate)]));
}

export async function getConteudo(id: string): Promise<RotConteudo | null> {
  const s = await prisma.script.findUnique({ where: { id } });
  return s ? toConteudo(s) : null;
}

/** Atualiza o roteiro a partir do fluxo de aprovação (mesmos nomes de campo de antes). */
export async function updateRoteiroScript(
  id: string,
  fields: {
    script_tarefa?: string;
    prazo_roteiro?: string | null;
    data_postagem?: string | null;
    previsao_postagem?: string | null;
    comentarios?: string | null;
    link_drive?: string;
    legenda?: string;
    link_capa?: string;
    responsavel?: string;
  }
): Promise<void> {
  if (Object.keys(fields).length === 0) return;
  const cur = await prisma.script.findUnique({ where: { id } });
  if (!cur) return;
  const day = (v: string | null | undefined) => (v ? new Date(String(v).slice(0, 10) + "T00:00:00.000Z") : null);
  const data: Record<string, unknown> = {};
  if (fields.script_tarefa !== undefined) {
    const st = stageFromLabel(fields.script_tarefa);
    if (st) {
      data.stage = st;
      if (st === "CONCLUIDO" && cur.stage !== "CONCLUIDO") data.completedAt = new Date();
    }
  }
  if (fields.prazo_roteiro !== undefined) data.scriptDeadline = day(fields.prazo_roteiro);
  if (fields.data_postagem !== undefined) data.postDate = day(fields.data_postagem);
  if (fields.previsao_postagem !== undefined) data.plannedDate = day(fields.previsao_postagem);
  if (fields.comentarios !== undefined) data.stageNote = fields.comentarios;
  if (fields.link_drive !== undefined) data.driveUrl = fields.link_drive;
  if (fields.legenda !== undefined) data.caption = fields.legenda;
  if (fields.link_capa !== undefined) data.coverUrl = fields.link_capa;
  if (fields.responsavel !== undefined) {
    const m = await prisma.teamMember.findFirst({ where: { OR: [{ name: { equals: fields.responsavel, mode: "insensitive" } }, { nickname: { equals: fields.responsavel, mode: "insensitive" } }] } });
    if (m) data.ownerId = m.id;
  }
  // Regra BRJ: concluído → previsão = data de postagem
  const stage = (data.stage as string | undefined) ?? cur.stage;
  const post = (data.postDate as Date | null | undefined) ?? cur.postDate;
  if (stage === "CONCLUIDO" && post) data.plannedDate = post;
  await prisma.script.update({ where: { id }, data });
}
