"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCheckin, saveCsOnboarding, toggleChecklist, togglePlanItem, type CheckinInput, type PlanItem } from "@/app/(os)/pantActions";
import { CHECKIN_QUESTIONS, CHURN_SIGNALS, HEALTH_CLASS, ONBOARDING_CALL_STEPS, ONBOARDING_RECORD_FIELDS, WEEKDAYS } from "@/lib/os/pant";

function useAct() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) return setErr(r.error ?? "Erro");
      setErr(null);
      after?.();
      router.refresh();
    });
  return { pending, err, run };
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export type CheckinDTO = CheckinInput & { id?: string; weekOf: string };

function ScoreInput({ label, value, onChange, hint }: { label: string; value: number | null | undefined; onChange: (v: number | null) => void; hint: string }) {
  return (
    <div>
      <span className="os-label">{label}</span>
      <div className="flex gap-1">
        {Array.from({ length: 11 }, (_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onChange(value === i ? null : i)}
            className={`h-7 w-7 rounded-md text-xs ${value === i ? (i >= 7 ? "bg-emerald-500 text-black" : i >= 5 ? "bg-amber-400 text-black" : "bg-red-500 text-white") : "bg-white/5 text-zinc-400 hover:bg-white/10"}`}
          >
            {i}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">{hint}</p>
    </div>
  );
}

/** Formulário do check-in semanal (modal). */
export function CheckinButton({ clientId, clientName, initial, label = "Registrar check-in", className = "os-btn py-1.5" }: { clientId: string; clientName: string; initial?: CheckinDTO | null; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && <CheckinModal clientId={clientId} clientName={clientName} initial={initial} onClose={() => setOpen(false)} />}
    </>
  );
}

function CheckinModal({ clientId, clientName, initial, onClose }: { clientId: string; clientName: string; initial?: CheckinDTO | null; onClose: () => void }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState<CheckinDTO>(
    initial ?? { weekOf: today(), sent: true, responded: false, numbersShared: false, churnSignals: [], valueScore: null, expectationScore: null, classification: null }
  );
  const set = (p: Partial<CheckinDTO>) => setF((x) => ({ ...x, ...p }));
  const toggleSignal = (k: string) => set({ churnSignals: f.churnSignals?.includes(k) ? f.churnSignals.filter((x) => x !== k) : [...(f.churnSignals ?? []), k] });
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-black/70 p-4 md:p-8" onMouseDown={onClose}>
      <div className="w-full max-w-3xl rounded-2xl border border-white/10 bg-[#141414] p-5" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-white">Check-in semanal · {clientName}</h3>
            <p className="text-xs text-zinc-400">Registro da semana. Valor e expectativa alimentam o health score; sinais de churn puxam a cor.</p>
          </div>
          <button className="text-zinc-500 hover:text-white" onClick={onClose}>✕</button>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <label className="block"><span className="os-label">Semana de</span><input type="date" className="os-input py-1.5" value={f.weekOf} onChange={(e) => set({ weekOf: e.target.value })} /></label>
            <div className="flex flex-wrap gap-3 text-sm text-zinc-300">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!f.sent} onChange={(e) => set({ sent: e.target.checked })} /> Mandei o check-in</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!f.responded} onChange={(e) => set({ responded: e.target.checked })} /> Cliente respondeu</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!f.numbersShared} onChange={(e) => set({ numbersShared: e.target.checked })} /> Números compartilhados</label>
            </div>
            {CHECKIN_QUESTIONS.map((q) => (
              <label key={q.key} className="block">
                <span className="os-label">{q.label}</span>
                <textarea className="os-input" rows={2} value={(f[q.key] as string | null) ?? ""} onChange={(e) => set({ [q.key]: e.target.value } as Partial<CheckinDTO>)} />
              </label>
            ))}
          </div>
          <div className="space-y-4">
            <ScoreInput label="Percepção de valor (0 a 10)" value={f.valueScore} onChange={(v) => set({ valueScore: v })} hint="O cliente enxerga valor no que paga?" />
            <ScoreInput label="Alinhamento de expectativa (0 a 10)" value={f.expectationScore} onChange={(v) => set({ expectationScore: v })} hint="O que ele espera bate com o que foi combinado?" />
            <div>
              <span className="os-label">Sinais de churn</span>
              <div className="flex flex-wrap gap-1.5">
                {CHURN_SIGNALS.map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => toggleSignal(c.key)}
                    className={`rounded-md border px-2 py-1 text-xs ${f.churnSignals?.includes(c.key) ? "border-red-500/50 bg-red-500/15 text-red-200" : "border-white/10 text-zinc-400 hover:border-white/30"}`}
                  >
                    {c.label}{c.grave ? " ⚠" : ""}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="os-label">Cor (opcional, se quiser marcar à mão)</span>
              <div className="flex gap-1.5">
                {(Object.keys(HEALTH_CLASS) as (keyof typeof HEALTH_CLASS)[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => set({ classification: f.classification === k ? null : k })}
                    className={`rounded-md border px-2.5 py-1 text-xs ${f.classification === k ? (k === "VERDE" ? "border-emerald-500 bg-emerald-500/20 text-emerald-200" : k === "AMARELO" ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-red-500 bg-red-500/20 text-red-200") : "border-white/10 text-zinc-400"}`}
                  >
                    {HEALTH_CLASS[k].label}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="os-label">Ação combinada (dono e data)</span>
              <textarea className="os-input" rows={3} value={f.action ?? ""} onChange={(e) => set({ action: e.target.value })} placeholder="Ex.: call com o decisor quinta 10h (Bruno); ajustar a campanha até sexta (Giulia)" />
            </label>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button className="os-btn" disabled={pending} onClick={() => run(() => saveCheckin(clientId, f), onClose)}>{pending ? "Salvando…" : "Salvar check-in"}</button>
          <button className="os-btn-ghost" onClick={onClose}>Cancelar</button>
          {err && <span className="text-xs text-red-300">{err}</span>}
        </div>
      </div>
    </div>
  );
}

/** Onboarding de CS: datas, dia do check-in, registro pós-onboarding e plano de 15 dias. */
export function CsOnboardingForm({
  clientId,
  initial,
}: {
  clientId: string;
  initial: { onboardingCallAt: string | null; kickoffAt: string | null; checkinWeekday: number; record: Record<string, string>; plan15: PlanItem[] };
}) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState(initial);
  const [saved, setSaved] = useState(false);
  const setPlan = (i: number, p: Partial<PlanItem>) => setF((x) => ({ ...x, plan15: x.plan15.map((it, j) => (j === i ? { ...it, ...p } : it)) }));
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="os-label">Call de onboarding</span><input type="datetime-local" className="os-input py-1.5" value={f.onboardingCallAt ?? ""} onChange={(e) => setF({ ...f, onboardingCallAt: e.target.value || null })} /></label>
          <label><span className="os-label">Kickoff</span><input type="date" className="os-input py-1.5" value={f.kickoffAt ?? ""} onChange={(e) => setF({ ...f, kickoffAt: e.target.value || null })} /></label>
          <label><span className="os-label">Dia fixo do check-in</span>
            <select className="os-input py-1.5" value={f.checkinWeekday} onChange={(e) => setF({ ...f, checkinWeekday: Number(e.target.value) })}>
              {WEEKDAYS.map((w, i) => (i === 0 || i === 6 ? null : <option key={i} value={i}>{w}</option>))}
            </select>
          </label>
        </div>
        <details className="rounded-lg border border-white/10 p-3 text-sm text-zinc-300">
          <summary className="cursor-pointer text-zinc-200">Roteiro da call de onboarding (5 etapas)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-zinc-400">{ONBOARDING_CALL_STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        </details>
        <div className="space-y-2">
          <div className="text-sm font-medium text-white">Registro pós-onboarding</div>
          {ONBOARDING_RECORD_FIELDS.map((r) => (
            <label key={r.key} className="block">
              <span className="os-label">{r.label}</span>
              <textarea className="os-input" rows={2} value={f.record[r.key] ?? ""} onChange={(e) => setF({ ...f, record: { ...f.record, [r.key]: e.target.value } })} />
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <div className="text-sm font-medium text-white">Plano de ação dos primeiros 15 dias</div>
        <p className="text-xs text-zinc-500">O que o cliente vai ver entregue nas duas primeiras semanas, com dono e data.</p>
        {f.plan15.map((it, i) => (
          <div key={it.id} className="flex gap-2">
            <input type="checkbox" className="mt-2" checked={!!it.done} onChange={(e) => setPlan(i, { done: e.target.checked })} />
            <input className="os-input flex-1 py-1.5" value={it.text} onChange={(e) => setPlan(i, { text: e.target.value })} placeholder="Entrega" />
            <input className="os-input w-28 py-1.5" value={it.owner ?? ""} onChange={(e) => setPlan(i, { owner: e.target.value })} placeholder="Dono" />
            <input type="date" className="os-input w-36 py-1.5" value={it.due ?? ""} onChange={(e) => setPlan(i, { due: e.target.value })} />
            <button className="text-zinc-600 hover:text-red-300" onClick={() => setF({ ...f, plan15: f.plan15.filter((_, j) => j !== i) })}>✕</button>
          </div>
        ))}
        <button className="os-btn-ghost py-1 text-xs" onClick={() => setF({ ...f, plan15: [...f.plan15, { id: Math.random().toString(36).slice(2, 10), text: "", owner: "", due: "", done: false }] })}>+ Item</button>
      </div>
      <div className="flex items-center gap-3 xl:col-span-2">
        <button
          className="os-btn"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                saveCsOnboarding(clientId, {
                  onboardingCallAt: f.onboardingCallAt,
                  kickoffAt: f.kickoffAt,
                  checkinWeekday: f.checkinWeekday,
                  record: f.record,
                  plan15: f.plan15,
                }),
              () => setSaved(true)
            )
          }
        >
          Salvar onboarding
        </button>
        {saved && !err && <span className="text-xs text-emerald-300">Salvo.</span>}
        {err && <span className="text-xs text-red-300">{err}</span>}
      </div>
    </div>
  );
}

export function PlanCheck({ clientId, item }: { clientId: string; item: PlanItem }) {
  const { pending, run } = useAct();
  return (
    <label className={`flex items-start gap-2 text-sm ${item.done ? "text-zinc-500 line-through" : "text-zinc-200"}`}>
      <input type="checkbox" className="mt-1" disabled={pending} checked={!!item.done} onChange={() => run(() => togglePlanItem(clientId, item.id))} />
      <span>{item.text}{item.owner ? ` · ${item.owner}` : ""}{item.due ? ` · ${item.due.slice(8, 10)}/${item.due.slice(5, 7)}` : ""}</span>
    </label>
  );
}

/** Checklist persistido (rotinas, rituais, arsenal). */
export function Checklist({ storeKey, items, done }: { storeKey: string; items: string[]; done: string[] }) {
  const { pending, run } = useAct();
  const [local, setLocal] = useState(done);
  return (
    <ul className="space-y-1.5">
      {items.map((it) => {
        const on = local.includes(it);
        return (
          <li key={it}>
            <label className={`flex items-start gap-2 text-sm ${on ? "text-zinc-500 line-through" : "text-zinc-200"}`}>
              <input
                type="checkbox"
                className="mt-1"
                disabled={pending}
                checked={on}
                onChange={() => {
                  setLocal((l) => (on ? l.filter((x) => x !== it) : [...l, it]));
                  run(() => toggleChecklist(storeKey, it));
                }}
              />
              <span>{it}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}
