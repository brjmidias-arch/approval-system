"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createClientWithOnboarding } from "@/app/(os)/actions";
import { SERVICES } from "@/lib/os/constants";
import { onboardingPreview } from "@/lib/os/onboardingPreview";

type Opt = { id: string; name: string };

export default function NewClientForm({ members, adAccounts, isAdmin, defaults, leadId }: { members: Opt[]; adAccounts: Opt[]; isAdmin: boolean; leadId?: string | null; defaults?: { name?: string; instagram?: string; whatsapp?: string; segment?: string; city?: string; value?: number } }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState({
    name: defaults?.name ?? "",
    code: "",
    segment: defaults?.segment ?? "",
    city: defaults?.city ?? "",
    instagram: defaults?.instagram ?? "",
    whatsapp: defaults?.whatsapp ?? "",
    email: "",
    ownerId: "",
    services: ["SOCIAL_MEDIA"] as string[],
    startDate: new Date().toISOString().slice(0, 10),
    monthlyValue: defaults?.value ? String(defaults.value) : "",
    months: "6",
    billingDay: "10",
    setupValue: "",
    paymentMethod: "PIX",
    adAccountId: "",
    driveFolderUrl: "",
    whatsappGroup: "",
    runOnboarding: true,
  });
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const preview = useMemo(() => onboardingPreview(f.services), [f.services]);

  function submit() {
    setErr(null);
    start(async () => {
      const r = await createClientWithOnboarding({
        name: f.name,
        code: f.code,
        segment: f.segment,
        city: f.city,
        instagram: f.instagram,
        whatsapp: f.whatsapp,
        email: f.email,
        ownerId: f.ownerId || null,
        services: f.services,
        startDate: f.startDate,
        driveFolderUrl: f.driveFolderUrl,
        whatsappGroup: f.whatsappGroup,
        adAccountId: f.adAccountId || null,
        runOnboarding: f.runOnboarding,
        leadId: leadId ?? null,
        contract:
          isAdmin && Number(f.monthlyValue) > 0
            ? {
                monthlyValue: Number(f.monthlyValue),
                months: Number(f.months) || 6,
                billingDay: Number(f.billingDay) || 10,
                setupValue: f.setupValue ? Number(f.setupValue) : null,
                paymentMethod: f.paymentMethod,
              }
            : null,
      });
      if (!r.ok) return setErr(r.error);
      router.push(`/clientes/${r.data}?tab=timeline`);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <section className="rounded-xl border border-white/10 bg-[#151515] p-5">
          <h2 className="text-sm font-medium text-white mb-4">Dados do cliente</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className="os-label">Nome *</span><input className="os-input" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Ex.: Clínica Otimize" /></label>
            <label><span className="os-label">Código curto (usado nas tarefas)</span><input className="os-input uppercase" value={f.code} onChange={(e) => set("code", e.target.value)} placeholder="Ex.: OTM" maxLength={8} /></label>
            <label><span className="os-label">Segmento</span><input className="os-input" value={f.segment} onChange={(e) => set("segment", e.target.value)} placeholder="Odontologia, estética, advocacia…" /></label>
            <label><span className="os-label">Cidade</span><input className="os-input" value={f.city} onChange={(e) => set("city", e.target.value)} /></label>
            <label><span className="os-label">Instagram</span><input className="os-input" value={f.instagram} onChange={(e) => set("instagram", e.target.value)} placeholder="@perfil" /></label>
            <label><span className="os-label">WhatsApp do contato</span><input className="os-input" value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} /></label>
            <label><span className="os-label">E-mail</span><input className="os-input" value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
            <label>
              <span className="os-label">Responsável na BRJ</span>
              <select className="os-input" value={f.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
                <option value="">—</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label><span className="os-label">Pasta no Drive</span><input className="os-input" value={f.driveFolderUrl} onChange={(e) => set("driveFolderUrl", e.target.value)} placeholder="Pode deixar para o onboarding" /></label>
          </div>
        </section>

        <section className="rounded-xl border border-white/10 bg-[#151515] p-5">
          <h2 className="text-sm font-medium text-white mb-3">Serviços contratados</h2>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SERVICES).map(([k, v]) => {
              const on = f.services.includes(k);
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => set("services", on ? f.services.filter((s) => s !== k) : [...f.services, k])}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${on ? "border-violet-400 bg-violet-500/20 text-white" : "border-white/10 text-zinc-400 hover:text-white"}`}
                >
                  {on ? "✓ " : ""}{v.label}
                </button>
              );
            })}
          </div>
          {adAccounts.length > 0 && (f.services.includes("TRAFEGO") || f.services.includes("CQC")) && (
            <label className="block mt-4 max-w-md">
              <span className="os-label">Conta de anúncio do cliente</span>
              <select className="os-input" value={f.adAccountId} onChange={(e) => set("adAccountId", e.target.value)}>
                <option value="">Vincular depois</option>
                {adAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          )}
        </section>

        <section className="rounded-xl border border-white/10 bg-[#151515] p-5">
          <h2 className="text-sm font-medium text-white mb-4">Contrato</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label><span className="os-label">Início (assinatura)</span><input type="date" className="os-input" value={f.startDate} onChange={(e) => set("startDate", e.target.value)} /></label>
            {isAdmin && (
              <>
                <label><span className="os-label">Mensalidade (R$)</span><input type="number" className="os-input" value={f.monthlyValue} onChange={(e) => set("monthlyValue", e.target.value)} /></label>
                <label><span className="os-label">Duração (meses)</span><input type="number" className="os-input" value={f.months} onChange={(e) => set("months", e.target.value)} /></label>
                <label><span className="os-label">Dia de vencimento</span><input type="number" className="os-input" value={f.billingDay} onChange={(e) => set("billingDay", e.target.value)} /></label>
                <label><span className="os-label">Setup / implantação (R$)</span><input type="number" className="os-input" value={f.setupValue} onChange={(e) => set("setupValue", e.target.value)} /></label>
                <label>
                  <span className="os-label">Forma de pagamento</span>
                  <select className="os-input" value={f.paymentMethod} onChange={(e) => set("paymentMethod", e.target.value)}>
                    <option>PIX</option><option>BOLETO</option><option>CARTAO</option>
                  </select>
                </label>
              </>
            )}
          </div>
        </section>
      </div>

      <aside className="space-y-4">
        <section className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-5 sticky top-6">
          <h2 className="text-sm font-medium text-white">Onboarding automático</h2>
          <p className="text-xs text-zinc-400 mt-1">Pelo Manual de Processos, o sistema vai criar:</p>
          <ul className="mt-3 space-y-2 text-sm">
            {preview.processes.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span className="text-zinc-200">{p.nome}</span>
                <span className="text-xs text-zinc-500 whitespace-nowrap">{p.etapas} etapas</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 border-t border-white/10 pt-3 text-xs text-zinc-400">
            {preview.tasks} tarefas na esteira · ~{Math.round(preview.minutes / 60)}h de trabalho · responsáveis pela função de cada etapa · linha do tempo iniciada · cobranças geradas
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-zinc-300">
            <input type="checkbox" checked={f.runOnboarding} onChange={(e) => set("runOnboarding", e.target.checked)} /> Criar as tarefas de onboarding agora
          </label>
          {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
          <button className="os-btn w-full mt-4" disabled={pending || !f.name.trim()} onClick={submit}>
            {pending ? "Criando…" : "Cadastrar e iniciar onboarding"}
          </button>
        </section>
      </aside>
    </div>
  );
}
