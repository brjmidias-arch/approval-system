"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addAdAccount, updateAdAccount } from "@/app/(os)/actions";

type Acc = { id: string; name: string; clientId: string | null; isAgency: boolean; active: boolean; datasetId: string | null };

export default function AdAccountsManager({ accounts, clients }: { accounts: Acc[]; clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const act = (fn: () => Promise<unknown>) => start(async () => { await fn(); router.refresh(); });

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-zinc-500 border-b border-white/10">
              <th className="py-2 pr-3 font-medium">Conta</th>
              <th className="pr-3 font-medium">Cliente</th>
              <th className="pr-3 font-medium">Conta da BRJ (aquisição)</th>
              <th className="pr-3 font-medium">Conjunto de dados (CQC)</th>
              <th className="pr-3 font-medium">Ativa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {accounts.map((a) => (
              <tr key={a.id}>
                <td className="py-2 pr-3">
                  <div className="text-zinc-200">{a.name}</div>
                  <div className="text-[11px] text-zinc-500">{a.id}</div>
                </td>
                <td className="pr-3">
                  <select className="os-input py-1" disabled={pending || a.isAgency} value={a.clientId ?? ""} onChange={(e) => act(() => updateAdAccount(a.id, { clientId: e.target.value || null }))}>
                    <option value="">—</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </td>
                <td className="pr-3">
                  <input type="checkbox" checked={a.isAgency} disabled={pending} onChange={(e) => act(() => updateAdAccount(a.id, { isAgency: e.target.checked, ...(e.target.checked ? { clientId: null } : {}) }))} />
                </td>
                <td className="pr-3">
                  <input
                    className="os-input py-1"
                    defaultValue={a.datasetId ?? ""}
                    placeholder="ID do conjunto"
                    onBlur={(e) => e.target.value !== (a.datasetId ?? "") && act(() => updateAdAccount(a.id, { datasetId: e.target.value }))}
                  />
                </td>
                <td className="pr-3">
                  <input type="checkbox" checked={a.active} disabled={pending} onChange={(e) => act(() => updateAdAccount(a.id, { active: e.target.checked }))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!id.trim()) return;
          act(() => addAdAccount(id, name));
          setId("");
          setName("");
        }}
      >
        <input className="os-input max-w-[220px] py-1.5" placeholder="ID da conta (act_…)" value={id} onChange={(e) => setId(e.target.value)} />
        <input className="os-input max-w-[260px] py-1.5" placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="os-btn-ghost py-1.5" disabled={pending}>+ Adicionar conta</button>
      </form>
    </div>
  );
}
