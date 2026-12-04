"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPayable, deleteDailyKpi, deletePayable, payPayable, saveDailyKpi, setTransactionClass } from "@/app/(os)/pantActions";
import { COST_CLASSES, KPI_CHANNELS } from "@/lib/os/pant";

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
const yesterday = () => {
  const d = new Date(Date.now() - 3 * 3600000 - 86400000);
  return d.toISOString().slice(0, 10);
};

const KPI_FIELDS = [
  ["spend", "Verba (R$)"],
  ["leads", "Leads"],
  ["mqls", "MQLs"],
  ["approaches", "Abordagens"],
  ["replies", "Respostas"],
  ["connected", "Conexões"],
  ["scheduled", "Agendadas"],
  ["held", "Realizadas"],
  ["sales", "Vendas"],
] as const;

export function KpiForm() {
  const { pending, err, run } = useAct();
  const [f, setF] = useState<Record<string, string>>({ date: yesterday(), channel: "ANUNCIO" });
  const [ok, setOk] = useState(false);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label><span className="os-label">Dia</span><input type="date" className="os-input py-1.5" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label><span className="os-label">Canal</span>
          <select className="os-input py-1.5" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>
            {Object.entries(KPI_CHANNELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {KPI_FIELDS.map(([k, l]) => (
          <label key={k}><span className="os-label">{l}</span><input type="number" min={0} className="os-input w-24 py-1.5" value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input className="os-input max-w-md py-1.5" placeholder="Observação do dia (trava, teste, mudança)" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <button
          className="os-btn py-1.5"
          disabled={pending}
          onClick={() =>
            run(
              () =>
                saveDailyKpi({
                  date: f.date,
                  channel: f.channel,
                  notes: f.notes,
                  ...Object.fromEntries(KPI_FIELDS.map(([k]) => [k, f[k] === undefined || f[k] === "" ? null : Number(f[k])])),
                }),
              () => setOk(true)
            )
          }
        >
          Lançar
        </button>
        {ok && !err && <span className="text-xs text-emerald-300">Lançado (mesmo dia e canal substitui).</span>}
        {err && <span className="text-xs text-red-300">{err}</span>}
      </div>
    </div>
  );
}

export function DeleteKpi({ id }: { id: string }) {
  const { pending, run } = useAct();
  return <button className="text-zinc-600 hover:text-red-300" disabled={pending} onClick={() => confirm("Excluir este lançamento?") && run(() => deleteDailyKpi(id))}>✕</button>;
}

export function PayableForm({ categories }: { categories: string[] }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ description: "", category: categories[0] ?? "Outros", costClass: "ESSENCIAL", amount: "", dueDate: "", recurring: true });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-[180px] flex-1"><span className="os-label">Descrição</span><input className="os-input py-1.5" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label><span className="os-label">Categoria</span>
        <select className="os-input py-1.5" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{categories.map((c) => <option key={c}>{c}</option>)}</select>
      </label>
      <label><span className="os-label">Classe</span>
        <select className="os-input py-1.5" value={f.costClass} onChange={(e) => setF({ ...f, costClass: e.target.value })}>{Object.entries(COST_CLASSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
      </label>
      <label><span className="os-label">Valor</span><input type="number" className="os-input w-28 py-1.5" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label><span className="os-label">Vencimento</span><input type="date" className="os-input py-1.5" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></label>
      <label className="flex items-center gap-1 pb-2 text-xs text-zinc-400"><input type="checkbox" checked={f.recurring} onChange={(e) => setF({ ...f, recurring: e.target.checked })} /> mensal</label>
      <button className="os-btn py-1.5" disabled={pending} onClick={() => run(() => createPayable({ ...f, amount: Number(f.amount) }), () => setF({ ...f, description: "", amount: "" }))}>+ Conta a pagar</button>
      {err && <span className="pb-2 text-xs text-red-300">{err}</span>}
    </div>
  );
}

export function PayableActions({ id, accounts }: { id: string; accounts: { id: string; name: string }[] }) {
  const { pending, err, run } = useAct();
  const [acc, setAcc] = useState(accounts[0]?.id ?? "");
  return (
    <span className="flex items-center gap-1">
      <select className="os-input w-auto py-0.5 text-xs" value={acc} onChange={(e) => setAcc(e.target.value)}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button className="os-btn-ghost py-0.5 text-xs" disabled={pending} onClick={() => run(() => payPayable(id, { date: new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10), accountId: acc || null }))}>Pagar</button>
      <button className="text-xs text-zinc-600 hover:text-red-300" disabled={pending} onClick={() => confirm("Excluir esta conta a pagar?") && run(() => deletePayable(id))}>✕</button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </span>
  );
}

export function CostClassSelect({ id, value }: { id: string; value: string | null }) {
  const { pending, run } = useAct();
  return (
    <select
      className={`os-input w-auto py-0.5 text-xs ${value ? "" : "border-amber-500/40 text-amber-300"}`}
      disabled={pending}
      value={value ?? ""}
      onChange={(e) => run(() => setTransactionClass(id, { costClass: e.target.value || null }))}
    >
      <option value="">classificar…</option>
      {Object.entries(COST_CLASSES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
    </select>
  );
}
