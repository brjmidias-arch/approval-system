"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  applyDistribution,
  buildChargeMessage,
  createPeriods,
  deletePeriod,
  previewDistribution,
  saveEditorialProfile,
  updatePeriod,
} from "@/app/(os)/roteirizacao/actions";
import { CAPTURE } from "@/lib/os/roteiro";

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, after?: (d: unknown) => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return setErr(r.error ?? "Erro");
      setErr(null);
      after?.(r.data);
      router.refresh();
    });
  return { pending, err, run };
}

const TONE: Record<string, string> = {
  amber: "border-amber-500/30 text-amber-300",
  sky: "border-sky-500/30 text-sky-300",
  emerald: "border-emerald-500/30 text-emerald-300",
  zinc: "border-white/10 text-zinc-400",
};

/** Botões rápidos do card do período: captação, vídeo/arte e "ok manual". */
export function PeriodQuick({ p }: { p: { id: string; captureStatus: string; hasVideo: boolean; hasArt: boolean; okOverride: boolean } }) {
  const { pending, run } = useAct();
  const cap = CAPTURE[p.captureStatus] ?? CAPTURE.AGUARDANDO;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button disabled={pending} onClick={() => run(() => updatePeriod(p.id, { captureStatus: cap.next }))} className={`rounded-md border px-1.5 py-0.5 text-[11px] ${TONE[cap.color]}`} title="Clique para mudar">
        📹 {cap.label}
      </button>
      <button disabled={pending} onClick={() => run(() => updatePeriod(p.id, { hasVideo: !p.hasVideo }))} className={`rounded-md border px-1.5 py-0.5 text-[11px] ${p.hasVideo ? "border-white/20 text-zinc-200" : "border-white/5 text-zinc-600 line-through"}`}>🎬 vídeo</button>
      <button disabled={pending} onClick={() => run(() => updatePeriod(p.id, { hasArt: !p.hasArt }))} className={`rounded-md border px-1.5 py-0.5 text-[11px] ${p.hasArt ? "border-white/20 text-zinc-200" : "border-white/5 text-zinc-600 line-through"}`}>🎨 arte</button>
      <button disabled={pending} onClick={() => run(() => updatePeriod(p.id, { okOverride: !p.okOverride }))} className={`rounded-md border px-1.5 py-0.5 text-[11px] ${p.okOverride ? "border-emerald-500/40 text-emerald-300" : "border-white/10 text-zinc-500"}`} title="Marcar o mês como ok mesmo sem bater a meta">
        {p.okOverride ? "✓ ok manual" : "marcar ok"}
      </button>
    </div>
  );
}

export function CreatePeriods({ clientId, defaults }: { clientId: string; defaults: { startMonth: string; scriptsTarget: number; deadlineDay: number } }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ startMonth: defaults.startMonth, months: 6, scriptsTarget: defaults.scriptsTarget, deadlineDay: defaults.deadlineDay, hasVideo: true, hasArt: true });
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label><span className="os-label">Mês de início</span><input type="month" className="os-input py-1.5" value={f.startMonth} onChange={(e) => setF({ ...f, startMonth: e.target.value })} /></label>
      <label><span className="os-label">Meses</span><input type="number" className="os-input w-20 py-1.5" value={f.months} onChange={(e) => setF({ ...f, months: Number(e.target.value) })} /></label>
      <label><span className="os-label">Roteiros/mês</span><input type="number" className="os-input w-24 py-1.5" value={f.scriptsTarget} onChange={(e) => setF({ ...f, scriptsTarget: Number(e.target.value) })} /></label>
      <label><span className="os-label">Prazo (dia do mês anterior)</span><input type="number" className="os-input w-24 py-1.5" value={f.deadlineDay} onChange={(e) => setF({ ...f, deadlineDay: Number(e.target.value) })} /></label>
      <label className="flex items-center gap-1 text-xs text-zinc-400 pb-2"><input type="checkbox" checked={f.hasVideo} onChange={(e) => setF({ ...f, hasVideo: e.target.checked })} /> vídeo</label>
      <label className="flex items-center gap-1 text-xs text-zinc-400 pb-2"><input type="checkbox" checked={f.hasArt} onChange={(e) => setF({ ...f, hasArt: e.target.checked })} /> arte</label>
      <button className="os-btn py-1.5" disabled={pending} onClick={() => run(() => createPeriods(clientId, f), (d) => { const r = d as { created: number; skipped: number }; setMsg(`${r.created} criado(s)${r.skipped ? `, ${r.skipped} já existia(m)` : ""}.`); })}>
        Criar períodos
      </button>
      {msg && <span className="text-xs text-emerald-300 pb-2">{msg}</span>}
      {err && <span className="text-xs text-red-300 pb-2">{err}</span>}
    </div>
  );
}

export function PeriodRow({ p, count }: { p: { id: string; month: string; title: string | null; scriptsTarget: number; scriptDeadline: string | null; productionDeadline: string | null; captureStatus: string; hasVideo: boolean; hasArt: boolean; okOverride: boolean; briefing: string | null }; count: number }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ title: p.title ?? "", scriptsTarget: p.scriptsTarget, scriptDeadline: p.scriptDeadline ?? "", productionDeadline: p.productionDeadline ?? "", briefing: p.briefing ?? "" });
  const [openB, setOpenB] = useState(false);
  return (
    <div className="rounded-lg border border-white/10 p-3 space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-20 pb-1.5 text-sm font-medium text-white">{p.month.split("-").reverse().join("/")}</div>
        <label><span className="os-label">Tema do mês</span><input className="os-input py-1" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label><span className="os-label">Meta</span><input type="number" className="os-input w-16 py-1" value={f.scriptsTarget} onChange={(e) => setF({ ...f, scriptsTarget: Number(e.target.value) })} /></label>
        <label><span className="os-label">Prazo roteiros</span><input type="date" className="os-input py-1" value={f.scriptDeadline} onChange={(e) => setF({ ...f, scriptDeadline: e.target.value })} /></label>
        <label><span className="os-label">Prazo produção</span><input type="date" className="os-input py-1" value={f.productionDeadline} onChange={(e) => setF({ ...f, productionDeadline: e.target.value })} /></label>
        <span className={`pb-1.5 text-xs ${count >= f.scriptsTarget ? "text-emerald-300" : "text-zinc-400"}`}>{count}/{f.scriptsTarget} roteiros</span>
        <button className="os-btn-ghost py-1" disabled={pending} onClick={() => run(() => updatePeriod(p.id, f))}>Salvar</button>
        <button className="text-xs text-zinc-500 hover:text-white pb-1.5" onClick={() => setOpenB((v) => !v)}>briefing</button>
        <button className="text-xs text-zinc-600 hover:text-red-300 pb-1.5 ml-auto" disabled={pending} onClick={() => confirm("Excluir o período? (os roteiros continuam)") && run(() => deletePeriod(p.id))}>excluir</button>
      </div>
      <PeriodQuick p={p} />
      {openB && (
        <div className="space-y-1">
          <textarea className="os-input" rows={4} placeholder="Briefing do mês: campanhas, datas, pedidos do cliente, estratégia" value={f.briefing} onChange={(e) => setF({ ...f, briefing: e.target.value })} />
          <button className="os-btn-ghost py-1 text-xs" disabled={pending} onClick={() => run(() => updatePeriod(p.id, { briefing: f.briefing }))}>Salvar briefing</button>
        </div>
      )}
      {err && <p className="text-xs text-red-300">{err}</p>}
    </div>
  );
}

export function EditorialProfileForm({
  clientId,
  initial,
}: {
  clientId: string;
  initial: { audience: string | null; toneOfVoice: string | null; editorialLines: string[]; procedures: string[]; promptBase: string | null; scriptsPerMonth: number; postsPerWeek: number; scriptDeadlineDay: number; instagram: string | null; segment: string | null; city: string | null };
}) {
  const { pending, err, run } = useAct();
  const [ok, setOk] = useState(false);
  const [f, setF] = useState({
    ...initial,
    audience: initial.audience ?? "",
    toneOfVoice: initial.toneOfVoice ?? "",
    promptBase: initial.promptBase ?? "",
    instagram: initial.instagram ?? "",
    segment: initial.segment ?? "",
    city: initial.city ?? "",
    linesText: initial.editorialLines.join("\n"),
    procText: initial.procedures.join("\n"),
  });
  const inp = (k: "instagram" | "segment" | "city", l: string) => (
    <label><span className="os-label">{l}</span><input className="os-input py-1.5" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {inp("instagram", "Instagram")}
          {inp("segment", "Nicho")}
          {inp("city", "Cidade")}
        </div>
        <label className="block"><span className="os-label">Público-alvo</span><textarea className="os-input" rows={3} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} /></label>
        <label className="block"><span className="os-label">Tom de voz</span><textarea className="os-input" rows={2} value={f.toneOfVoice} onChange={(e) => setF({ ...f, toneOfVoice: e.target.value })} /></label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="os-label">Roteiros/mês</span><input type="number" className="os-input py-1.5" value={f.scriptsPerMonth} onChange={(e) => setF({ ...f, scriptsPerMonth: Number(e.target.value) })} /></label>
          <label><span className="os-label">Posts/semana</span><input type="number" className="os-input py-1.5" value={f.postsPerWeek} onChange={(e) => setF({ ...f, postsPerWeek: Number(e.target.value) })} /></label>
          <label><span className="os-label">Prazo (dia)</span><input type="number" className="os-input py-1.5" value={f.scriptDeadlineDay} onChange={(e) => setF({ ...f, scriptDeadlineDay: Number(e.target.value) })} /></label>
        </div>
      </div>
      <div className="space-y-3">
        <label className="block"><span className="os-label">Linhas editoriais (uma por linha)</span><textarea className="os-input" rows={4} value={f.linesText} onChange={(e) => setF({ ...f, linesText: e.target.value })} placeholder={"Produtos\nCampanhas\nViral"} /></label>
        <label className="block"><span className="os-label">Serviços / procedimentos (um por linha)</span><textarea className="os-input" rows={4} value={f.procText} onChange={(e) => setF({ ...f, procText: e.target.value })} /></label>
        <label className="block"><span className="os-label">Instruções extras para o prompt</span><textarea className="os-input" rows={3} value={f.promptBase} onChange={(e) => setF({ ...f, promptBase: e.target.value })} /></label>
      </div>
      <div className="flex items-center gap-3 lg:col-span-2">
        <button
          className="os-btn"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                saveEditorialProfile(clientId, {
                  audience: f.audience, toneOfVoice: f.toneOfVoice, promptBase: f.promptBase, instagram: f.instagram, segment: f.segment, city: f.city,
                  editorialLines: f.linesText.split("\n"), procedures: f.procText.split("\n"),
                  scriptsPerMonth: f.scriptsPerMonth, postsPerWeek: f.postsPerWeek, scriptDeadlineDay: f.scriptDeadlineDay,
                }),
              () => setOk(true)
            )
          }
        >
          Salvar perfil
        </button>
        {ok && !err && <span className="text-xs text-emerald-300">Salvo.</span>}
        {err && <span className="text-xs text-red-300">{err}</span>}
      </div>
    </div>
  );
}

export function DistributeButton({ clientId }: { clientId: string }) {
  const { pending, err, run } = useAct();
  const [items, setItems] = useState<Awaited<ReturnType<typeof previewDistribution>> | null>(null);
  const [from, setFrom] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = async (start?: string) => {
    setLoading(true);
    try {
      setItems(await previewDistribution(clientId, start || null));
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <button className="os-btn-ghost py-1.5" onClick={() => load()}>{loading ? "Calculando…" : "📅 Distribuir previsões"}</button>
      {msg && <span className="text-xs text-emerald-300">{msg}</span>}
      {items && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/70 p-6" onMouseDown={() => setItems(null)}>
          <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#141414] p-5" onMouseDown={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-white">Distribuir previsões</h3>
            <p className="mt-1 text-xs text-zinc-400">Sem domingo, sem dias seguidos, alternando feed e reels, no ritmo de posts por semana do cliente. Só preenche quem está sem data.</p>
            <div className="mt-3 flex items-end gap-2">
              <label><span className="os-label">A partir de</span><input type="date" className="os-input py-1.5" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <button className="os-btn-ghost py-1.5" onClick={() => load(from)}>Recalcular</button>
            </div>
            {items.length === 0 ? (
              <p className="mt-4 text-sm text-zinc-400">Todos os roteiros já têm data.</p>
            ) : (
              <ul className="mt-4 max-h-80 space-y-1 overflow-y-auto text-sm">
                {items.map((i) => (
                  <li key={i.id} className="flex justify-between gap-2">
                    <span className="truncate text-zinc-200">{i.type === "ARTE" ? "🎨" : "🎬"} {i.title ?? "Sem título"}</span>
                    <span className="whitespace-nowrap text-violet-300">{new Date(i.date + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" })}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4 flex gap-2">
              <button className="os-btn" disabled={pending || !items.length} onClick={() => run(() => applyDistribution(items.map((i) => ({ id: i.id, date: i.date }))), (d) => { setMsg(`${d} previsões salvas.`); setItems(null); })}>Confirmar</button>
              <button className="os-btn-ghost" onClick={() => setItems(null)}>Cancelar</button>
            </div>
            {err && <p className="mt-2 text-xs text-red-300">{err}</p>}
          </div>
        </div>
      )}
    </>
  );
}

export function ChargeMessage() {
  const [text, setText] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <button className="os-btn-ghost py-1.5" onClick={async () => setText(await buildChargeMessage())}>📋 Mensagem de cobrança</button>
      {text && (
        <div className="mt-2 space-y-2">
          <textarea className="os-input font-mono text-xs" rows={8} value={text} readOnly />
          <button className="os-btn-ghost py-1 text-xs" onClick={() => { navigator.clipboard.writeText(text); setCopied(true); }}>{copied ? "Copiado ✓" : "Copiar"}</button>
        </div>
      )}
    </div>
  );
}
