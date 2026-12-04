"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addScriptComment,
  copyScriptToMonth,
  createScript,
  deleteScript,
  getScriptDetail,
  sendToProduction,
  updateScript,
} from "@/app/(os)/roteirizacao/actions";
import type { ClientEditorial, ScriptDTO } from "@/lib/os/roteiroData";
import { buildPrompt, FORMATS, STAGE, stagesFor, standardLayout, type StageKey } from "@/lib/os/roteiro";

type Opt = { id: string; name: string };
type Detail = Awaited<ReturnType<typeof getScriptDetail>>;

function monthOptions(): { v: string; l: string }[] {
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const now = new Date();
  return Array.from({ length: 15 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2 + i, 1));
    return { v: d.toISOString().slice(0, 7), l: `${nomes[d.getUTCMonth()]}/${String(d.getUTCFullYear()).slice(2)}` };
  });
}

export default function ScriptEditor({
  script,
  draft,
  client,
  members,
  onClose,
}: {
  script?: ScriptDTO;
  draft?: { clientId: string; month: string; type?: string; plannedDate?: string };
  client: ClientEditorial;
  members: Opt[];
  onClose: () => void;
}) {
  const router = useRouter();
  const isNew = !script;
  const [f, setF] = useState(() => ({
    type: script?.type ?? draft?.type ?? "VIDEO",
    format: script?.format ?? ((draft?.type ?? "VIDEO") === "ARTE" ? "CARROSSEL" : "REELS"),
    title: script?.title ?? "",
    editorialLine: script?.editorialLine ?? "",
    content: script?.content ?? "",
    caption: script?.caption ?? "",
    referenceUrl: script?.referenceUrl ?? "",
    driveUrl: script?.driveUrl ?? "",
    coverUrl: script?.coverUrl ?? "",
    stage: script?.stage ?? "ROTEIRIZACAO",
    stageNote: script?.stageNote ?? "",
    scriptDeadline: script?.scriptDeadline ?? "",
    plannedDate: script?.plannedDate ?? draft?.plannedDate ?? "",
    postDate: script?.postDate ?? "",
    postTime: script?.postTime ?? "",
    ownerId: script?.ownerId ?? "",
  }));
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  const [detail, setDetail] = useState<Detail | null>(null);
  const [comment, setComment] = useState("");
  const [transcript, setTranscript] = useState("");
  const [showPrompt, setShowPrompt] = useState(false);
  const [moveTo, setMoveTo] = useState("");
  const [withCapture, setWithCapture] = useState(true);
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [pending, start] = useTransition();
  const locked = !isNew && script!.stage === "CONCLUIDO";
  const dirty = useMemo(() => JSON.stringify(f), [f]);
  const [saved, setSaved] = useState(dirty);

  const load = () => script && getScriptDetail(script.id).then(setDetail).catch(() => undefined);
  useEffect(() => {
    load();
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, okMsg: string, after?: (d: unknown) => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return setMsg({ t: r.error ?? "Erro", ok: false });
      setMsg({ t: okMsg, ok: true });
      after?.(r.data);
      router.refresh();
    });

  function save(close = false) {
    const payload = { ...f, ownerId: f.ownerId || null };
    if (isNew)
      run(() => createScript({ ...payload, clientId: draft!.clientId, month: draft!.month }), "Roteiro criado.", () => onClose());
    else
      // a etapa só vai junto se foi mudada aqui (evita desfazer uma mudança feita no kanban ou pela esteira)
      run(() => updateScript(script!.id, f.stage === script!.stage ? { ...payload, stage: undefined } : payload), "Salvo.", () => {
        setSaved(dirty);
        if (close) onClose();
      });
  }

  const prompt = buildPrompt(client, { type: f.type, editorialLine: f.editorialLine || null, title: f.title || null, referenceUrl: f.referenceUrl || null }, transcript);
  const stageInfo = STAGE[f.stage as StageKey];

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/70 p-3 md:p-8" onMouseDown={onClose}>
      <div className="w-full max-w-6xl rounded-2xl border border-white/10 bg-[#141414] shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 p-5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="h-2 w-2 rounded-full" style={{ background: client.color || "#a78bfa" }} />
              {client.name} · {(script?.month ?? draft?.month ?? "").split("-").reverse().join("/")}
            </div>
            <input
              className="mt-1 w-full bg-transparent text-xl font-semibold text-white outline-none placeholder:text-zinc-600"
              placeholder="Tema do conteúdo"
              value={f.title}
              onChange={(e) => set("title", e.target.value)}
              disabled={pending}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg border border-white/10 p-0.5">
                {[
                  ["VIDEO", "🎬 Vídeo"],
                  ["ARTE", "🎨 Arte"],
                ].map(([k, l]) => (
                  <button key={k} disabled={locked} onClick={() => setF((p) => ({ ...p, type: k, format: k === "ARTE" ? "CARROSSEL" : "REELS" }))} className={`rounded-md px-2.5 py-1 text-xs ${f.type === k ? "bg-white/10 text-white" : "text-zinc-400"}`}>
                    {l}
                  </button>
                ))}
              </div>
              <select className="os-input w-auto py-1 text-xs" value={f.format} onChange={(e) => set("format", e.target.value)}>
                {Object.entries(FORMATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <select className="os-input w-auto py-1 text-xs" value={f.stage} onChange={(e) => set("stage", e.target.value)}>
                {stagesFor(f.type).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              {locked && <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-xs text-emerald-300">Concluído: datas travadas</span>}
            </div>
          </div>
          <button onClick={onClose} className="text-2xl leading-none text-zinc-500 hover:text-white">×</button>
        </div>

        <div className="grid gap-5 p-5 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-4">
            {f.stage === "AJUSTE" && (
              <label className="block">
                <span className="os-label text-orange-300">O que precisa ajustar</span>
                <textarea className="os-input border-orange-500/30" rows={2} value={f.stageNote} onChange={(e) => set("stageNote", e.target.value)} />
              </label>
            )}
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span className="os-label mb-0">Roteiro</span>
                <span className="flex gap-2">
                  <button className="text-xs text-violet-300 hover:underline" onClick={() => set("content", f.content.trim() ? f.content + "\n\n" + standardLayout(f.type) : standardLayout(f.type))}>
                    Inserir layout padrão
                  </button>
                  <button className="text-xs text-violet-300 hover:underline" onClick={() => setShowPrompt((v) => !v)}>
                    {showPrompt ? "Fechar prompt" : "Prompt para o Claude"}
                  </button>
                </span>
              </div>
              {showPrompt && (
                <div className="mb-2 rounded-lg border border-violet-500/30 bg-violet-500/5 p-3 space-y-2">
                  <textarea className="os-input text-xs" rows={3} placeholder="(opcional) cole aqui a transcrição do vídeo de referência para modelar" value={transcript} onChange={(e) => setTranscript(e.target.value)} />
                  <button
                    className="os-btn-ghost py-1 text-xs"
                    onClick={() => {
                      navigator.clipboard.writeText(prompt);
                      setMsg({ t: "Prompt copiado. Cole no Claude e traga o roteiro de volta.", ok: true });
                    }}
                  >
                    Copiar prompt com o contexto do cliente
                  </button>
                </div>
              )}
              <textarea
                className="os-input min-h-[340px] font-mono text-[13px] leading-relaxed"
                value={f.content}
                onChange={(e) => set("content", e.target.value)}
                placeholder="Cole o roteiro ou use o layout padrão (estratégia, referências, ganchos, blocos com imagem, texto na tela e fala)."
              />
            </div>
            <label className="block">
              <span className="os-label">Legenda</span>
              <textarea className="os-input" rows={4} value={f.caption} onChange={(e) => set("caption", e.target.value)} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label><span className="os-label">Referência</span><input className="os-input py-1.5" value={f.referenceUrl} onChange={(e) => set("referenceUrl", e.target.value)} placeholder="link do Instagram" /></label>
              <label><span className="os-label">Pasta no Drive</span><input className="os-input py-1.5" value={f.driveUrl} onChange={(e) => set("driveUrl", e.target.value)} /></label>
              <label><span className="os-label">Capa</span><input className="os-input py-1.5" value={f.coverUrl} onChange={(e) => set("coverUrl", e.target.value)} /></label>
            </div>
          </div>

          <aside className="space-y-3">
            <label className="block">
              <span className="os-label">Linha editorial</span>
              <input className="os-input py-1.5" list="linhas" value={f.editorialLine} onChange={(e) => set("editorialLine", e.target.value)} />
              <datalist id="linhas">{client.editorialLines.map((l) => <option key={l} value={l} />)}</datalist>
            </label>
            <label className="block">
              <span className="os-label">Responsável pelo roteiro</span>
              <select className="os-input py-1.5" value={f.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
                <option value="">—</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label className="block"><span className="os-label">Prazo do roteiro</span><input type="date" className="os-input py-1.5" value={f.scriptDeadline} onChange={(e) => set("scriptDeadline", e.target.value)} /></label>
            <label className="block"><span className="os-label">Previsão de postagem</span><input type="date" disabled={locked} className="os-input py-1.5 disabled:opacity-50" value={f.plannedDate} onChange={(e) => set("plannedDate", e.target.value)} /></label>
            <div className="grid grid-cols-[1fr_90px] gap-2">
              <label><span className="os-label">Data de postagem</span><input type="date" disabled={locked} className="os-input py-1.5 disabled:opacity-50" value={f.postDate} onChange={(e) => set("postDate", e.target.value)} /></label>
              <label><span className="os-label">Hora</span><input type="time" className="os-input py-1.5" value={f.postTime} onChange={(e) => set("postTime", e.target.value)} /></label>
            </div>
            {f.stage === "CONCLUIDO" && !f.postDate && <p className="text-xs text-amber-300">Concluído precisa da data de postagem (ela vira a previsão).</p>}

            <div className="flex gap-2 pt-1">
              <button className="os-btn flex-1" disabled={pending} onClick={() => save(false)}>{pending ? "Salvando…" : isNew ? "Criar roteiro" : "Salvar"}</button>
              {!isNew && dirty !== saved && <button className="os-btn-ghost" disabled={pending} onClick={() => save(true)}>Salvar e fechar</button>}
            </div>
            {msg && <p className={`text-xs ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.t}</p>}

            {!isNew && (
              <>
                <div className="rounded-lg border border-white/10 p-3 space-y-2">
                  <div className="text-xs font-medium text-zinc-300">Produção</div>
                  {detail?.tasks.length ? (
                    <ul className="space-y-1 text-xs">
                      {detail.tasks.map((t) => (
                        <li key={t.id} className="flex justify-between gap-2">
                          <a className="truncate text-zinc-300 hover:underline" href={`/esteira?task=${t.id}`}>{t.title}</a>
                          <span className={t.status === "CONCLUIDO" ? "text-emerald-300" : "text-zinc-500"}>{t.status === "CONCLUIDO" ? "feito" : t.who ?? "—"}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <>
                      <p className="text-xs text-zinc-500">Roteiro aprovado? Mande para a esteira com tudo na descrição.</p>
                      {f.type !== "ARTE" && (
                        <label className="flex items-center gap-1.5 text-xs text-zinc-400"><input type="checkbox" checked={withCapture} onChange={(e) => setWithCapture(e.target.checked)} /> precisa de captação</label>
                      )}
                      <button className="os-btn-ghost w-full py-1 text-xs" disabled={pending} onClick={() => run(() => sendToProduction(script!.id, { withCapture: f.type !== "ARTE" && withCapture }), "Tarefas criadas na esteira.", (d) => {
                        load();
                        if (typeof d === "string" && d !== f.stage) {
                          const n = { ...f, stage: d };
                          const wasClean = dirty === saved;
                          setF(n);
                          if (wasClean) setSaved(JSON.stringify(n));
                        }
                      })}>
                        Enviar para produção
                      </button>
                    </>
                  )}
                  {detail?.approval.length ? (
                    <div className="border-t border-white/10 pt-2 text-xs text-zinc-400">
                      No sistema de aprovação:{" "}
                      {detail.approval.map((a) => (
                        <a key={a.id} className="text-violet-300 hover:underline" href={`/admin/campaigns/${a.campaignId}`}>{a.status.toLowerCase()} </a>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="rounded-lg border border-white/10 p-3">
                  <div className="text-xs font-medium text-zinc-300 mb-2">Comentários</div>
                  <ul className="space-y-2 max-h-48 overflow-y-auto">
                    {detail?.comments.map((c) => (
                      <li key={c.id} className="text-xs">
                        <span className="text-zinc-500">{c.author} · {new Date(c.createdAt).toLocaleDateString("pt-BR")}</span>
                        <div className="text-zinc-200 whitespace-pre-wrap">{c.body}</div>
                      </li>
                    ))}
                    {detail && !detail.comments.length && <li className="text-xs text-zinc-600">Sem comentários.</li>}
                  </ul>
                  <form
                    className="mt-2 flex gap-1"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!comment.trim()) return;
                      run(() => addScriptComment(script!.id, comment), "Comentário salvo.", () => { setComment(""); load(); });
                    }}
                  >
                    <input className="os-input py-1 text-xs" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comentar" />
                    <button className="os-btn-ghost py-1 text-xs">+</button>
                  </form>
                </div>

                <div className="rounded-lg border border-white/10 p-3 space-y-2">
                  <div className="flex gap-1">
                    <select className="os-input py-1 text-xs" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                      <option value="">Outro mês…</option>
                      {monthOptions().map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}
                    </select>
                    <button className="os-btn-ghost py-1 text-xs" disabled={!moveTo || pending} onClick={() => run(() => copyScriptToMonth(script!.id, moveTo, false), "Cópia criada.")}>Copiar</button>
                    <button className="os-btn-ghost py-1 text-xs" disabled={!moveTo || pending || locked} onClick={() => run(() => copyScriptToMonth(script!.id, moveTo, true), "Movido.", () => onClose())}>Mover</button>
                  </div>
                  <div className="flex justify-between">
                    {locked ? (
                      <button className="text-xs text-amber-300 hover:underline" onClick={() => run(() => updateScript(script!.id, { stage: "PRONTO_PROGRAMAR", reopen: true }), "Reaberto.", () => onClose())}>Reabrir post</button>
                    ) : <span />}
                    <button className="text-xs text-zinc-500 hover:text-red-300" onClick={() => confirm("Excluir este roteiro?") && run(() => deleteScript(script!.id), "Excluído.", () => onClose())}>Excluir</button>
                  </div>
                </div>
              </>
            )}
            <p className="text-[11px] text-zinc-600">Etapa atual: {stageInfo?.label}</p>
          </aside>
        </div>
      </div>
    </div>
  );
}
