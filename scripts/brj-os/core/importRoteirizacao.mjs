// Migra o BRJ Operacional (Supabase da roteirização, tabelas rot_*) para o BRJ OS.
// Idempotente: pode rodar mais de uma vez (atualiza o que já existe, não duplica).
//   CLI: node scripts/brj-os/import-roteirizacao-full.mjs [--dry]  ·  rota: /api/os/setup?step=rot[-dry]
// Precisa de ROTEIRIZACAO_SUPABASE_URL e ROTEIRIZACAO_SUPABASE_SERVICE_ROLE_KEY no .env.
//
// O que vai para onde:
//   rot_clientes  → Client (casa por roteiroClienteId ou nome; cria se não existir) + perfil editorial
//   rot_periodos  → EditorialPeriod (cliente + mês)
//   rot_scripts   → Script (MESMO id, para os links do Sistema de Aprovação continuarem funcionando)
//                   status antigo (script_tarefa / script_fase) → uma etapa só
//                   comentarios JSON → ScriptComment; texto solto → observação da etapa
//   rot_tarefas   → Task da esteira
//   rot_cal_ok    → EditorialPeriod.calendarOk
import { createClient } from "@supabase/supabase-js";


const norm = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const day = (v) => (v ? new Date(String(v).slice(0, 10) + "T00:00:00.000Z") : null);
const arr = (v) => (Array.isArray(v) ? v.filter(Boolean).map(String) : typeof v === "string" && v.trim() ? v.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) : []);

const LABEL_TO_STAGE = {
  "pré-roteirização": "PRE_ROTEIRO", "roteirização": "ROTEIRIZACAO", "aprovação de roteirização": "APROVACAO_ROTEIRO", "aprovação do roteiro": "APROVACAO_ROTEIRO",
  "captação de vídeos": "CAPTACAO", "captação": "CAPTACAO", "edição de arte": "PRODUCAO", "edição de vídeo": "PRODUCAO", "edição / design": "PRODUCAO",
  "aguardando conexão do sistema de aprovações": "PRODUCAO", "revisão interna": "REVISAO_INTERNA", "aprovação cliente": "APROVACAO_CLIENTE",
  "aprovação do cliente": "APROVACAO_CLIENTE", "cliente/interno pede ajuste": "AJUSTE", "ajuste solicitado": "AJUSTE", "criar capa": "CRIAR_CAPA",
  "pronto para programar": "PRONTO_PROGRAMAR", "concluído": "CONCLUIDO", "concluido": "CONCLUIDO",
};
const PHASES = {
  VIDEO: ["PRE_ROTEIRO", "ROTEIRIZACAO", "APROVACAO_ROTEIRO", "CAPTACAO", "PRODUCAO", "REVISAO_INTERNA", "AJUSTE", "CRIAR_CAPA", "PRONTO_PROGRAMAR"],
  ARTE: ["PRE_ROTEIRO", "ROTEIRIZACAO", "APROVACAO_ROTEIRO", "PRODUCAO", "REVISAO_INTERNA", "AJUSTE", "CRIAR_CAPA", "PRONTO_PROGRAMAR"],
};
function stageOf(s, type) {
  const byLabel = s.script_tarefa ? LABEL_TO_STAGE[String(s.script_tarefa).trim().toLowerCase()] : null;
  if (byLabel) return byLabel;
  if (s.concluido_em) return "CONCLUIDO";
  if (s.script_fase != null) {
    const list = PHASES[type];
    return s.script_fase >= list.length ? "CONCLUIDO" : list[s.script_fase] ?? "ROTEIRIZACAO";
  }
  return "ROTEIRIZACAO";
}
const CAPTURE = { aguardando: "AGUARDANDO", agendada: "AGENDADA", captado: "CAPTADO", nao_precisa: "NAO_PRECISA" };

async function all(rot, table) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await rot.from(table).select("*").range(from, from + 999);
    if (error) {
      if (/does not exist|relation/i.test(error.message)) return out;
      throw new Error(`${table}: ${error.message}`);
    }
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * @param {import("@prisma/client").PrismaClient} p
 * @param {{ dry?: boolean, log?: (...a: unknown[]) => void, url?: string, key?: string }} [opts]
 */
export async function importRoteirizacao(p, opts = {}) {
  const dry = !!opts.dry;
  const log = opts.log ?? console.log;
  const url = opts.url ?? process.env.ROTEIRIZACAO_SUPABASE_URL;
  const key = opts.key ?? process.env.ROTEIRIZACAO_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("ROTEIRIZACAO_SUPABASE_URL/KEY não configurados");
  const rot = createClient(url, key, { auth: { persistSession: false } });
  const [rc, rp, rs, rt, rok] = await Promise.all([all(rot, "rot_clientes"), all(rot, "rot_periodos"), all(rot, "rot_scripts"), all(rot, "rot_tarefas"), all(rot, "rot_cal_ok")]);
  log(`BRJ Operacional: ${rc.length} clientes, ${rp.length} períodos, ${rs.length} roteiros, ${rt.length} tarefas, ${rok.length} calendários ok.`);

  const members = await p.teamMember.findMany();
  const memberByName = (name) => {
    if (!name) return null;
    const n = norm(name);
    return (
      members.find((m) => norm(m.name) === n || norm(m.nickname) === n) ??
      members.find((m) => norm(m.name).split(" ")[0] === n.split(" ")[0] || norm(m.nickname).split(" ")[0] === n.split(" ")[0]) ??
      null
    )?.id ?? null;
  };

  // ---------- clientes
  const clients = await p.client.findMany();
  const clientIdByRot = new Map();
  let createdClients = 0, updatedClients = 0;
  for (const r of rc) {
    let c = clients.find((x) => x.roteiroClienteId === r.id || x.id === r.id) ?? clients.find((x) => norm(x.name) === norm(r.nome));
    const ig = r.instagram_url ? "@" + String(r.instagram_url).replace(/\/+$/, "").split("/").pop() : null;
    const profile = {
      audience: r.publico_alvo ?? null,
      toneOfVoice: r.tom_de_voz ?? null,
      editorialLines: arr(r.linhas_editoriais),
      procedures: arr(r.procedimentos),
      referenceProfiles: r.referencias_instagram ?? undefined,
      promptBase: r.prompt_base ?? null,
      scriptsPerMonth: Number(r.qtd_roteiros_mes) || undefined,
      scriptDeadlineDay: Number(r.prazo_dia) || undefined,
    };
    if (!c) {
      createdClients++;
      if (dry) { clientIdByRot.set(r.id, `novo:${r.nome}`); continue; }
      c = await p.client.create({
        data: {
          name: r.nome, status: "ATIVO", services: ["SOCIAL_MEDIA"], roteiroClienteId: r.id, segment: r.nicho ?? null, city: r.cidade ?? null,
          instagram: ig, notes: r.observacoes ?? null, ...profile,
        },
      });
      clients.push(c);
    } else {
      updatedClients++;
      if (!dry)
        await p.client.update({
          where: { id: c.id },
          data: {
            roteiroClienteId: c.roteiroClienteId ?? r.id,
            segment: c.segment ?? r.nicho ?? null,
            city: c.city ?? r.cidade ?? null,
            instagram: c.instagram ?? ig,
            audience: c.audience ?? profile.audience,
            toneOfVoice: c.toneOfVoice ?? profile.toneOfVoice,
            editorialLines: c.editorialLines.length ? c.editorialLines : profile.editorialLines,
            procedures: c.procedures.length ? c.procedures : profile.procedures,
            referenceProfiles: c.referenceProfiles ?? profile.referenceProfiles,
            promptBase: c.promptBase ?? profile.promptBase,
            ...(profile.scriptsPerMonth ? { scriptsPerMonth: profile.scriptsPerMonth } : {}),
            ...(profile.scriptDeadlineDay ? { scriptDeadlineDay: profile.scriptDeadlineDay } : {}),
          },
        });
    }
    clientIdByRot.set(r.id, c.id);
  }
  log(`Clientes: ${updatedClients} vinculados/atualizados, ${createdClients} criados.`);

  // ---------- períodos
  let periods = 0;
  const okSet = new Set(rok.map((o) => `${o.cliente_id}|${o.mes_ano}`));
  for (const r of rp) {
    const clientId = clientIdByRot.get(r.cliente_id);
    if (!clientId || !r.mes_ano) continue;
    periods++;
    if (dry) continue;
    const data = {
      title: r.titulo_mes ?? null,
      scriptsTarget: Number(r.qtd_roteiros) || 8,
      hasVideo: r.tem_video ?? true,
      hasArt: r.tem_arte ?? true,
      scriptDeadline: day(r.data_vencimento),
      productionDeadline: day(r.prazo_producao),
      captureStatus: CAPTURE[r.captacao_status] ?? "AGUARDANDO",
      okOverride: !!r.ok_override,
      briefing: r.briefing ?? null,
      calendarOk: okSet.has(`${r.cliente_id}|${r.mes_ano}`),
    };
    await p.editorialPeriod.upsert({ where: { clientId_month: { clientId, month: r.mes_ano } }, create: { clientId, month: r.mes_ano, ...data }, update: data });
  }
  log(`Períodos: ${periods}.`);

  // ---------- roteiros
  let scripts = 0, comments = 0, orphan = 0;
  const byStage = {};
  for (const s of rs) {
    const clientId = clientIdByRot.get(s.cliente_id);
    if (!clientId) { orphan++; continue; }
    const type = String(s.tipo ?? "video").toLowerCase() === "arte" ? "ARTE" : "VIDEO";
    const stage = stageOf(s, type);
    byStage[stage] = (byStage[stage] ?? 0) + 1;
    let parsed = null;
    let note = s.status_descricao ?? null;
    if (s.comentarios) {
      try {
        const j = JSON.parse(s.comentarios);
        if (Array.isArray(j)) parsed = j;
        else note = note ?? String(s.comentarios);
      } catch {
        note = note ?? String(s.comentarios);
      }
    }
    const postDate = day(s.data_postagem);
    const data = {
      clientId,
      month: s.mes_ano ?? (postDate ?? day(s.previsao_postagem) ?? new Date()).toISOString().slice(0, 7),
      type,
      format: type === "VIDEO" ? "REELS" : null,
      editorialLine: s.linha_editorial ?? null,
      title: s.titulo ?? null,
      content: s.conteudo ?? null,
      caption: s.legenda ?? null,
      referenceUrl: s.link_referencia ?? null,
      driveUrl: s.link_drive ?? null,
      coverUrl: s.link_capa ?? null,
      asanaUrl: s.link_asana ?? null,
      stage,
      stageNote: note,
      scriptDeadline: day(s.prazo_roteiro),
      // concluído: previsão = data de postagem (regra BRJ)
      plannedDate: stage === "CONCLUIDO" && postDate ? postDate : day(s.previsao_postagem),
      postDate,
      ownerId: memberByName(s.responsavel),
      order: Number(s.script_ordem) || 0,
      completedAt: s.concluido_em ? new Date(s.concluido_em) : stage === "CONCLUIDO" ? postDate : null,
      createdBy: "BRJ Operacional",
    };
    scripts++;
    if (dry) continue;
    const exists = await p.script.findUnique({ where: { id: s.id }, select: { id: true, stage: true, _count: { select: { comments: true } } } });
    if (exists) {
      // não mexe em roteiro já concluído no BRJ OS
      if (exists.stage !== "CONCLUIDO") await p.script.update({ where: { id: s.id }, data });
    } else await p.script.create({ data: { id: s.id, ...data, createdAt: s.created_at ? new Date(s.created_at) : undefined } });
    if (parsed?.length && !exists?._count.comments) {
      for (const c of parsed) {
        if (!c?.texto) continue;
        await p.scriptComment.create({ data: { scriptId: s.id, author: c.autor ?? "BRJ Operacional", body: String(c.texto), createdAt: c.criado_em ? new Date(c.criado_em) : undefined } });
        comments++;
      }
    }
  }
  log(`Roteiros: ${scripts} (${orphan} sem cliente). Comentários: ${comments}.`);
  log("Por etapa:", byStage);

  // ---------- tarefas avulsas
  let tasks = 0;
  for (const t of rt) {
    const clientId = clientIdByRot.get(t.cliente_id);
    if (!t.titulo) continue;
    tasks++;
    if (dry) continue;
    const done = /conclu|feito|ok|finaliz/i.test(t.status_tarefa ?? "");
    const data = {
      title: t.titulo,
      description: [t.descricao, t.mes_ano ? `Mês: ${t.mes_ano}` : null].filter(Boolean).join("\n") || null,
      clientId: clientId ?? null,
      assigneeId: memberByName(t.responsavel),
      type: "ROTEIRO",
      status: done ? "CONCLUIDO" : "A_FAZER",
      dueDate: day(t.prazo),
      completedAt: done ? new Date() : null,
      source: "IMPORTACAO",
      createdBy: "BRJ Operacional",
    };
    await p.task.upsert({ where: { recurKey: `ROT:${t.id}` }, create: { ...data, recurKey: `ROT:${t.id}` }, update: { status: data.status, dueDate: data.dueDate, assigneeId: data.assigneeId } });
  }
  log(`Tarefas: ${tasks}.`);
  log(dry ? "Simulação: nada foi gravado." : "Importação concluída.");
}
