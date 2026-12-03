"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createInvoice, createTransaction, deleteTransaction, payInvoice, setInvoiceStatus, upsertFinAccount } from "@/app/(os)/actions";
import { FIN_CATEGORIES } from "@/lib/os/constants";

type Opt = { id: string; name: string };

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

export function TransactionForm({ accounts, clients, members }: { accounts: Opt[]; clients: Opt[]; members: Opt[] }) {
  const { pending, err, run } = useAct();
  const blank = { date: new Date().toISOString().slice(0, 10), type: "SAIDA" as "ENTRADA" | "SAIDA", category: FIN_CATEGORIES.SAIDA[0], description: "", amount: "", accountId: accounts[0]?.id ?? "", clientId: "", teamMemberId: "", isTransfer: false };
  const [f, setF] = useState(blank);
  const cats = FIN_CATEGORIES[f.type];
  return (
    <form
      className="grid gap-2 md:grid-cols-4 xl:grid-cols-8 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => createTransaction({ ...f, amount: Number(f.amount) }), () => setF({ ...blank, type: f.type, category: f.category, accountId: f.accountId }));
      }}
    >
      <label><span className="os-label">Data</span><input type="date" className="os-input py-1.5" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
      <label>
        <span className="os-label">Tipo</span>
        <select className="os-input py-1.5" value={f.type} onChange={(e) => { const t = e.target.value as "ENTRADA" | "SAIDA"; setF({ ...f, type: t, category: FIN_CATEGORIES[t][0] }); }}>
          <option value="ENTRADA">Entrada</option><option value="SAIDA">Saída</option>
        </select>
      </label>
      <label>
        <span className="os-label">Categoria</span>
        <select className="os-input py-1.5" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
      </label>
      <label className="xl:col-span-2"><span className="os-label">Descrição</span><input className="os-input py-1.5" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
      <label><span className="os-label">Valor (R$)</span><input type="number" step="0.01" className="os-input py-1.5" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label>
        <span className="os-label">Conta</span>
        <select className="os-input py-1.5" value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
          <option value="">—</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
      {f.type === "ENTRADA" ? (
        <label>
          <span className="os-label">Cliente</span>
          <select className="os-input py-1.5" value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}>
            <option value="">—</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      ) : (
        <label>
          <span className="os-label">Pessoa (equipe)</span>
          <select className="os-input py-1.5" value={f.teamMemberId} onChange={(e) => setF({ ...f, teamMemberId: e.target.value })}>
            <option value="">—</option>
            {members.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <label className="flex items-center gap-1.5 text-xs text-zinc-400 xl:col-span-2">
        <input type="checkbox" checked={f.isTransfer} onChange={(e) => setF({ ...f, isTransfer: e.target.checked })} /> transferência entre contas (não conta no resultado)
      </label>
      <button className="os-btn py-1.5" disabled={pending || !f.amount}>Lançar</button>
      {err && <p className="text-xs text-red-300 md:col-span-4">{err}</p>}
    </form>
  );
}

export function DeleteTxButton({ id }: { id: string }) {
  const { pending, run } = useAct();
  return <button disabled={pending} className="text-xs text-zinc-600 hover:text-red-300" onClick={() => confirm("Excluir lançamento?") && run(() => deleteTransaction(id))}>×</button>;
}

export function PayInvoice({ id, amount, accounts }: { id: string; amount: number; accounts: Opt[] }) {
  const { pending, err, run } = useAct();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ date: new Date().toISOString().slice(0, 10), amount: String(amount), accountId: accounts[0]?.id ?? "" });
  if (!open)
    return (
      <span className="flex gap-2">
        <button className="text-xs text-emerald-300 hover:underline" onClick={() => setOpen(true)}>dar baixa</button>
        <button className="text-xs text-zinc-500 hover:text-white" disabled={pending} onClick={() => confirm("Cancelar esta cobrança?") && run(() => setInvoiceStatus(id, "CANCELADO"))}>cancelar</button>
      </span>
    );
  return (
    <span className="flex flex-wrap items-center gap-1">
      <input type="date" className="os-input w-auto py-1 text-xs" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
      <input type="number" step="0.01" className="os-input w-24 py-1 text-xs" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
      <select className="os-input w-auto py-1 text-xs" value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })}>
        {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <button className="os-btn py-1 text-xs" disabled={pending} onClick={() => run(() => payInvoice(id, { date: f.date, amount: Number(f.amount), accountId: f.accountId || null }))}>ok</button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </span>
  );
}

export function NewInvoiceForm({ clients }: { clients: Opt[] }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ clientId: "", amount: "", dueDate: new Date().toISOString().slice(0, 10), description: "" });
  return (
    <form className="flex flex-wrap gap-2 items-end" onSubmit={(e) => { e.preventDefault(); run(() => createInvoice({ ...f, amount: Number(f.amount) }), () => setF({ ...f, amount: "", description: "" })); }}>
      <select className="os-input w-auto py-1.5" value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}>
        <option value="">Cliente…</option>
        {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <input className="os-input w-56 py-1.5" placeholder="Descrição (ex.: Landing page)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <input type="number" step="0.01" className="os-input w-28 py-1.5" placeholder="Valor" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
      <input type="date" className="os-input w-auto py-1.5" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
      <button className="os-btn-ghost py-1.5" disabled={pending || !f.clientId || !f.amount}>+ Cobrança avulsa</button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </form>
  );
}

export function AccountForm() {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ name: "", type: "CAIXA", openingBalance: "" });
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(() => upsertFinAccount({ ...f, openingBalance: Number(f.openingBalance || 0) }), () => setF({ name: "", type: "CAIXA", openingBalance: "" })); }}>
      <input className="os-input w-40 py-1.5" placeholder="Nome (ex.: Asaas)" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <select className="os-input w-auto py-1.5" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
        <option value="CAIXA">Caixa</option><option value="RESERVA">Reserva</option>
      </select>
      <input type="number" step="0.01" className="os-input w-32 py-1.5" placeholder="Saldo inicial" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} />
      <button className="os-btn-ghost py-1.5" disabled={pending || !f.name}>+ Conta</button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </form>
  );
}
