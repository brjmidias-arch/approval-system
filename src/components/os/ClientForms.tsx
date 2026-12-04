"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addClientEvent,
  deleteClientEvent,
  deleteGoal,
  runClientOnboarding,
  updateAdAccount,
  updateClient,
  upsertContract,
  upsertGoal,
} from "@/app/(os)/actions";
import { CLIENT_STATUS, EVENT_TYPES, GOAL_METRICS, SERVICES } from "@/lib/os/constants";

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

export function EventForm({ clientId }: { clientId: string }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ type: "NOTA", title: "", description: "", date: new Date().toISOString().slice(0, 10), link: "" });
  return (
    <form
      className="rounded-xl border border-white/10 bg-[#151515] p-4 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addClientEvent(clientId, f), () => setF({ ...f, title: "", description: "", link: "" }));
      }}
    >
      <div className="flex flex-wrap gap-2">
        <select className="os-input w-auto" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
          {Object.entries(EVENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.icon} {v.label}</option>)}
        </select>
        <input type="date" className="os-input w-auto" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        <input className="os-input flex-1 min-w-[200px]" placeholder="O que aconteceu? (reunião de alinhamento, recorde de leads, pediu pausa…)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      </div>
      <textarea className="os-input" rows={2} placeholder="Detalhes (opcional)" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <div className="flex gap-2">
        <input className="os-input" placeholder="Link (opcional)" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} />
        <button className="os-btn" disabled={pending || !f.title.trim()}>Adicionar à linha do tempo</button>
      </div>
      {err && <p className="text-xs text-red-300">{err}</p>}
    </form>
  );
}

export function DeleteEventButton({ id }: { id: string }) {
  const { pending, run } = useAct();
  return (
    <button disabled={pending} className="text-[11px] text-zinc-600 hover:text-red-300" onClick={() => confirm("Remover este evento?") && run(() => deleteClientEvent(id))}>
      remover
    </button>
  );
}

export function GoalEditor({ clientId, goals }: { clientId: string; goals: { id: string; metric: string; target: number; manualCurrent: number | null }[] }) {
  const { pending, err, run } = useAct();
  const [metric, setMetric] = useState("LEADS");
  const [target, setTarget] = useState("");
  return (
    <div>
      <ul className="space-y-1 mb-3">
        {goals.map((g) => (
          <li key={g.id} className="flex items-center justify-between text-sm">
            <span className="text-zinc-300">{GOAL_METRICS[g.metric]?.label ?? g.metric}</span>
            <span className="flex items-center gap-2">
              <span className="tabular-nums text-white">{g.target.toLocaleString("pt-BR")}/mês</span>
              <button className="text-xs text-zinc-600 hover:text-red-300" onClick={() => run(() => deleteGoal(g.id))}>×</button>
            </span>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => upsertGoal(clientId, metric, Number(target), GOAL_METRICS[metric].direction), () => setTarget(""));
        }}
      >
        <select className="os-input py-1.5" value={metric} onChange={(e) => setMetric(e.target.value)}>
          {Object.entries(GOAL_METRICS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <input type="number" step="any" className="os-input py-1.5 w-28" placeholder="Meta" value={target} onChange={(e) => setTarget(e.target.value)} />
        <button className="os-btn-ghost py-1.5" disabled={pending || !target}>+</button>
      </form>
      {err && <p className="text-xs text-red-300 mt-1">{err}</p>}
    </div>
  );
}

export function RunOnboardingButton({ clientId }: { clientId: string }) {
  const { pending, err, run } = useAct();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="date" className="os-input w-auto py-1.5" value={date} onChange={(e) => setDate(e.target.value)} />
      <button className="os-btn py-1.5" disabled={pending} onClick={() => run(() => runClientOnboarding(clientId, date))}>
        {pending ? "Gerando…" : "Gerar tarefas de onboarding"}
      </button>
      {err && <span className="text-xs text-red-300">{err}</span>}
    </div>
  );
}

type ClientEditable = {
  id: string;
  name: string;
  code: string | null;
  aliases: string[];
  segment: string | null;
  city: string | null;
  instagram: string | null;
  site: string | null;
  email: string | null;
  whatsapp: string | null;
  color: string | null;
  services: string[];
  ownerId: string | null;
  driveFolderUrl: string | null;
  whatsappGroup: string | null;
  notes: string | null;
  status: string;
  tools: unknown;
};

export function ClientSettings({
  client,
  members,
  adAccounts,
}: {
  client: ClientEditable;
  members: { id: string; name: string }[];
  adAccounts: { id: string; name: string; clientId: string | null; datasetId: string | null; paymentType: string | null; balanceRef: number | null }[];
}) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ ...client, aliasesText: client.aliases.join(", "), toolsText: client.tools ? JSON.stringify(client.tools, null, 2) : "" });
  const [ok, setOk] = useState(false);
  const set = (k: string, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const mine = adAccounts.filter((a) => a.clientId === client.id);
  const free = adAccounts.filter((a) => !a.clientId);

  function save() {
    let tools: unknown = null;
    if (f.toolsText.trim()) {
      try {
        tools = JSON.parse(f.toolsText);
      } catch {
        alert("O campo de ferramentas precisa ser um JSON válido.");
        return;
      }
    }
    run(
      () =>
        updateClient(client.id, {
          name: f.name,
          code: f.code,
          aliases: f.aliasesText.split(","),
          segment: f.segment,
          city: f.city,
          instagram: f.instagram,
          site: f.site,
          email: f.email,
          whatsapp: f.whatsapp,
          color: f.color,
          services: f.services,
          ownerId: f.ownerId,
          driveFolderUrl: f.driveFolderUrl,
          whatsappGroup: f.whatsappGroup,
          notes: f.notes,
          status: f.status,
          tools: tools as never,
        }),
      () => setOk(true)
    );
  }

  const input = (k: keyof typeof f, label: string, ph = "") => (
    <label>
      <span className="os-label">{label}</span>
      <input className="os-input" value={(f[k] as string) ?? ""} placeholder={ph} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-xl border border-white/10 bg-[#151515] p-5 space-y-3">
        <h3 className="text-sm font-medium text-white">Cadastro</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {input("name", "Nome")}
          {input("code", "Código curto", "MZH")}
          {input("aliasesText", "Apelidos (para reconhecer nas tarefas)", "Mazah, Loja Mazah")}
          {input("segment", "Segmento")}
          {input("city", "Cidade")}
          {input("instagram", "Instagram")}
          {input("site", "Site")}
          {input("email", "E-mail")}
          {input("whatsapp", "WhatsApp")}
          {input("whatsappGroup", "Grupo de WhatsApp (link/ID)")}
          {input("driveFolderUrl", "Pasta no Drive")}
          <label>
            <span className="os-label">Cor do cliente</span>
            <input type="color" className="h-9 w-full rounded-lg border border-white/10 bg-transparent" value={f.color ?? "#a78bfa"} onChange={(e) => set("color", e.target.value)} />
          </label>
          <label>
            <span className="os-label">Status</span>
            <select className="os-input" value={f.status} onChange={(e) => set("status", e.target.value)}>
              {Object.entries(CLIENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </label>
          <label>
            <span className="os-label">Responsável na BRJ</span>
            <select className="os-input" value={f.ownerId ?? ""} onChange={(e) => set("ownerId", e.target.value || null)}>
              <option value="">—</option>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        </div>
        <div>
          <span className="os-label">Serviços</span>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(SERVICES).map(([k, v]) => {
              const on = f.services.includes(k);
              return (
                <button key={k} type="button" onClick={() => set("services", on ? f.services.filter((s) => s !== k) : [...f.services, k])} className={`rounded-md border px-2 py-1 text-xs ${on ? "border-violet-400 bg-violet-500/20 text-white" : "border-white/10 text-zinc-400"}`}>
                  {v.label}
                </button>
              );
            })}
          </div>
        </div>
        <label className="block">
          <span className="os-label">Observações internas</span>
          <textarea className="os-input" rows={3} value={f.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
        </label>
        <div className="flex items-center gap-3">
          <button className="os-btn" disabled={pending} onClick={save}>{pending ? "Salvando…" : "Salvar"}</button>
          {ok && !err && <span className="text-xs text-emerald-300">Salvo.</span>}
          {err && <span className="text-xs text-red-300">{err}</span>}
        </div>
      </section>

      <section className="space-y-4">
        <div className="rounded-xl border border-white/10 bg-[#151515] p-5 space-y-3">
          <h3 className="text-sm font-medium text-white">Contas de anúncio e CQC</h3>
          {mine.length === 0 && <p className="text-xs text-zinc-500">Nenhuma conta vinculada.</p>}
          {mine.map((a) => (
            <AdAccountRow key={a.id} a={a} />
          ))}
          {free.length > 0 && (
            <select className="os-input" defaultValue="" onChange={(e) => e.target.value && run(() => updateAdAccount(e.target.value, { clientId: client.id }))}>
              <option value="">+ Vincular conta de anúncio…</option>
              {free.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.id})</option>)}
            </select>
          )}
        </div>
        <div className="rounded-xl border border-white/10 bg-[#151515] p-5 space-y-2">
          <h3 className="text-sm font-medium text-white">Outras ferramentas (Windsor e afins)</h3>
          <p className="text-xs text-zinc-500">
            Cada conexão do Windsor vira métrica no sistema. Formato: {`{"windsor":[{"connector":"instagram","account":"ID","fields":["follower_count","reach"]}], "crm":"SOFIA", "site":"…"}`}
          </p>
          <textarea className="os-input font-mono text-xs" rows={8} value={f.toolsText} onChange={(e) => set("toolsText", e.target.value)} />
          <button className="os-btn-ghost" disabled={pending} onClick={save}>Salvar ferramentas</button>
        </div>
      </section>
    </div>
  );
}

function AdAccountRow({ a }: { a: { id: string; name: string; datasetId: string | null; paymentType: string | null; balanceRef: number | null } }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({ datasetId: a.datasetId ?? "", paymentType: a.paymentType ?? "", balanceRef: a.balanceRef != null ? String(a.balanceRef) : "" });
  return (
    <div className="rounded-lg border border-white/10 p-3 space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="text-zinc-200">{a.name}</span>
        <button className="text-xs text-zinc-500 hover:text-red-300" onClick={() => run(() => updateAdAccount(a.id, { clientId: null }))}>desvincular</button>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <input className="os-input py-1.5" placeholder="ID do conjunto de dados (CQC)" value={f.datasetId} onChange={(e) => setF({ ...f, datasetId: e.target.value })} />
        <select className="os-input py-1.5" value={f.paymentType} onChange={(e) => setF({ ...f, paymentType: e.target.value })}>
          <option value="">Pagamento…</option>
          <option value="PIX">PIX (pré-pago)</option>
          <option value="CARTAO">Cartão</option>
        </select>
        <input className="os-input py-1.5" type="number" step="any" placeholder="Saldo PIX atual (R$)" value={f.balanceRef} onChange={(e) => setF({ ...f, balanceRef: e.target.value })} disabled={f.paymentType !== "PIX"} />
      </div>
      <button
        className="os-btn-ghost py-1"
        disabled={pending}
        onClick={() =>
          run(() =>
            updateAdAccount(a.id, {
              datasetId: f.datasetId,
              paymentType: f.paymentType || null,
              ...(f.paymentType === "PIX" && f.balanceRef !== (a.balanceRef != null ? String(a.balanceRef) : "") ? { balanceRef: Number(f.balanceRef) } : {}),
            })
          )
        }
      >
        Salvar conta
      </button>
      {err && <p className="text-xs text-red-300">{err}</p>}
    </div>
  );
}

export function ContractForm({ clientId, services, contract }: { clientId: string; services: string[]; contract?: { id: string; monthlyValue: number; startDate: string; months: number; billingDay: number; paymentMethod: string | null; status: string; fileUrl: string | null } }) {
  const { pending, err, run } = useAct();
  const [f, setF] = useState({
    monthlyValue: contract ? String(contract.monthlyValue) : "",
    startDate: contract?.startDate ?? new Date().toISOString().slice(0, 10),
    months: String(contract?.months ?? 6),
    billingDay: String(contract?.billingDay ?? 10),
    paymentMethod: contract?.paymentMethod ?? "PIX",
    status: contract?.status ?? "ATIVO",
    fileUrl: contract?.fileUrl ?? "",
  });
  return (
    <form
      className="grid gap-2 sm:grid-cols-4 items-end"
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          upsertContract({
            id: contract?.id,
            clientId,
            services,
            monthlyValue: Number(f.monthlyValue),
            startDate: f.startDate,
            months: Number(f.months),
            billingDay: Number(f.billingDay),
            paymentMethod: f.paymentMethod,
            status: f.status,
            fileUrl: f.fileUrl,
          })
        );
      }}
    >
      <label><span className="os-label">Mensalidade (R$)</span><input type="number" step="any" className="os-input py-1.5" value={f.monthlyValue} onChange={(e) => setF({ ...f, monthlyValue: e.target.value })} /></label>
      <label><span className="os-label">Início</span><input type="date" className="os-input py-1.5" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></label>
      <label><span className="os-label">Meses</span><input type="number" className="os-input py-1.5" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} /></label>
      <label><span className="os-label">Vencimento (dia)</span><input type="number" className="os-input py-1.5" value={f.billingDay} onChange={(e) => setF({ ...f, billingDay: e.target.value })} /></label>
      <label>
        <span className="os-label">Pagamento</span>
        <select className="os-input py-1.5" value={f.paymentMethod} onChange={(e) => setF({ ...f, paymentMethod: e.target.value })}>
          <option>PIX</option><option>BOLETO</option><option>CARTAO</option>
        </select>
      </label>
      <label>
        <span className="os-label">Status</span>
        <select className="os-input py-1.5" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="ATIVO">Ativo</option><option value="RENOVADO">Renovado</option><option value="ENCERRADO">Encerrado</option><option value="CANCELADO">Cancelado</option>
        </select>
      </label>
      <label className="sm:col-span-1"><span className="os-label">Link do contrato</span><input className="os-input py-1.5" value={f.fileUrl} onChange={(e) => setF({ ...f, fileUrl: e.target.value })} /></label>
      <button className="os-btn py-1.5" disabled={pending || !f.monthlyValue}>{contract ? "Salvar contrato" : "Registrar contrato"}</button>
      {err && <p className="text-xs text-red-300 sm:col-span-4">{err}</p>}
    </form>
  );
}
