import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { clientCards } from "@/lib/os/insights";
import { addDays, brl, dayUTC, fmtDate, monthKey, todayKey } from "@/lib/os/format";
import { SERVICES } from "@/lib/os/constants";
import { CHURN_LABEL, CS_JOURNEY, CS_ROUTINES, HEALTH_CLASS, ONBOARDING_RECORD_FIELDS, WEEKDAYS, type HealthClass } from "@/lib/os/pant";
import { getChecklists, isoWeek } from "@/lib/os/pantData";
import { Card, Empty, PageHeader, Progress, Stat, Tabs } from "@/components/os/ui";
import { ClassBadge, HealthDims } from "@/components/os/HealthDims";
import { CheckinButton, Checklist, type CheckinDTO } from "@/components/os/CsForms";
import type { PlanItem } from "@/app/(os)/pantActions";

export const dynamic = "force-dynamic";

const ORDER: Record<HealthClass, number> = { VERMELHO: 0, AMARELO: 1, VERDE: 2 };

function toDTO(k: { id: string; weekOf: Date } & Record<string, unknown>): CheckinDTO {
  return { ...(k as unknown as CheckinDTO), id: k.id, weekOf: k.weekOf.toISOString().slice(0, 10) };
}

export default async function CsPage({ searchParams }: { searchParams: { tab?: string } }) {
  const tab = searchParams.tab ?? "carteira";
  const t0 = todayKey();
  const today = dayUTC(t0);
  const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
  const cards = (await clientCards()).filter((c) => c.status !== "PAUSADO" || c.health.cls !== "VERDE");
  const byCls = (k: HealthClass) => cards.filter((c) => c.health.cls === k);
  const clients = await prisma.client.findMany({
    where: { id: { in: cards.map((c) => c.id) } },
    select: { id: true, checkinWeekday: true, onboardingCallAt: true, kickoffAt: true, onboardingRecord: true, plan15: true, startedAt: true, status: true, createdAt: true },
  });
  const cmap = new Map(clients.map((c) => [c.id, c]));
  const weekCheckins = await prisma.clientCheckin.findMany({ where: { weekOf: monday } });
  const wmap = new Map(weekCheckins.map((k) => [k.clientId, k]));
  const sorted = [...cards].sort((a, b) => ORDER[a.health.cls] - ORDER[b.health.cls] || a.health.score - b.health.score);
  const doneThisWeek = cards.filter((c) => wmap.has(c.id)).length;
  const activeCount = cards.filter((c) => c.status === "ATIVO").length;
  const renewSoon = cards.filter((c) => c.contractEnd && c.contractEnd <= addDays(today, 45));

  const tabs = [
    { key: "carteira", label: "Carteira" },
    { key: "checkins", label: "Check-ins da semana" },
    { key: "onboarding", label: "Onboarding e kickoff" },
    { key: "renovacoes", label: `Renovações (${renewSoon.length})` },
    { key: "expansao", label: "Expansão" },
    { key: "rotinas", label: "Rotinas" },
  ];

  return (
    <>
      <PageHeader
        title="Sucesso do cliente"
        subtitle="Health score da Pant, check-in semanal, onboarding com kickoff, renovação e expansão. Vermelho = intervenção em 24 a 48h."
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Verdes" value={byCls("VERDE").length} tone="good" />
        <Stat label="Amarelos" value={byCls("AMARELO").length} tone={byCls("AMARELO").length ? "warn" : undefined} />
        <Stat label="Vermelhos" value={byCls("VERMELHO").length} tone={byCls("VERMELHO").length ? "bad" : "good"} hint="intervir em 24 a 48h" />
        <Stat label="Check-ins da semana" value={`${doneThisWeek}/${activeCount}`} tone={doneThisWeek >= activeCount ? "good" : "warn"} />
        <Stat label="Renovações em 45 dias" value={renewSoon.length} hint={brl(renewSoon.reduce((s, c) => s + c.mrr, 0)) + " de MRR"} />
      </div>
      <Tabs items={tabs} active={tab} base="/cs" />

      {tab === "carteira" && (
        <div className="space-y-3">
          {sorted.length === 0 && <Empty>Nenhum cliente ativo.</Empty>}
          {sorted.map((c) => {
            const k = wmap.get(c.id);
            return (
              <Card key={c.id}>
                <div className="flex flex-wrap items-start gap-4">
                  <div className="min-w-[220px] flex-1">
                    <div className="flex items-center gap-2">
                      <Link href={`/clientes/${c.id}?tab=cs`} className="font-medium text-white hover:underline">{c.name}</Link>
                      <ClassBadge cls={c.health.cls} score={c.health.score} />
                    </div>
                    <div className="mt-1 text-xs text-zinc-400">
                      {c.services.map((s) => SERVICES[s]?.short ?? s).join(" · ")} · {brl(c.mrr)}/mês
                      {c.contractEnd && ` · contrato até ${fmtDate(c.contractEnd)}`}
                    </div>
                    {c.health.churnSignals.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {c.health.churnSignals.map((s) => <span key={s} className="rounded bg-red-500/15 px-1.5 py-0.5 text-[11px] text-red-200">{CHURN_LABEL[s] ?? s}</span>)}
                      </div>
                    )}
                    <div className="mt-2 text-xs text-zinc-300"><span className="text-zinc-500">Ação:</span> {c.health.action}</div>
                    {c.health.flags.length > 0 && <div className="mt-1 text-[11px] text-zinc-500">{c.health.flags.slice(0, 4).map((f) => f.text).join(" · ")}</div>}
                  </div>
                  <div className="w-[420px] max-w-full"><HealthDims dims={c.health.dims} cols={2} /></div>
                  <div className="flex w-40 flex-col items-end gap-2 text-right text-xs text-zinc-400">
                    <span>Último check-in: {c.health.lastCheckin ? fmtDate(c.health.lastCheckin) : "nunca"}</span>
                    <CheckinButton clientId={c.id} clientName={c.name} initial={k ? toDTO(k) : null} label={k ? "Editar check-in" : "Registrar check-in"} className={k ? "os-btn-ghost py-1" : "os-btn py-1"} />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {tab === "checkins" && (
        <div className="grid gap-4 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((wd) => {
            const list = cards.filter((c) => c.status === "ATIVO" && (cmap.get(c.id)?.checkinWeekday ?? 1) === wd);
            const isToday = today.getUTCDay() === wd;
            return (
              <Card key={wd} title={<span className={isToday ? "text-violet-300" : ""}>{WEEKDAYS[wd]}{isToday ? " · hoje" : ""}</span>}>
                {list.length === 0 ? <p className="text-xs text-zinc-600">—</p> : (
                  <ul className="space-y-2">
                    {list.map((c) => {
                      const k = wmap.get(c.id);
                      const late = !k && today.getUTCDay() > wd;
                      return (
                        <li key={c.id} className="text-sm">
                          <div className="flex items-center justify-between gap-1">
                            <Link href={`/clientes/${c.id}?tab=cs`} className="truncate text-zinc-200 hover:underline">{c.name}</Link>
                            {k ? <span className="text-[11px] text-emerald-300">{k.responded ? "✓ respondeu" : "✓ enviado"}</span> : late ? <span className="text-[11px] text-red-300">atrasado</span> : null}
                          </div>
                          {!k && <CheckinButton clientId={c.id} clientName={c.name} label="Registrar" className="mt-1 text-[11px] text-violet-300 hover:underline" />}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
          <p className="text-xs text-zinc-500 lg:col-span-5">Semana de {fmtDate(monday)}. O dia fixo de cada cliente é definido no onboarding (aba Sucesso do cliente na ficha).</p>
        </div>
      )}

      {tab === "onboarding" && <OnboardingTab cards={cards} cmap={cmap} today={today} />}

      {tab === "renovacoes" && (
        <Card title="Contratos que vencem em até 45 dias (Pant: conversar 30 a 45 dias antes)">
          {renewSoon.length === 0 ? <Empty>Nenhuma renovação próxima.</Empty> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-zinc-500"><th className="py-1.5 font-medium">Cliente</th><th className="font-medium">Vence</th><th className="font-medium">MRR</th><th className="font-medium">Saúde</th><th className="font-medium">O que levar</th></tr></thead>
              <tbody className="divide-y divide-white/5">
                {renewSoon.sort((a, b) => a.contractEnd!.getTime() - b.contractEnd!.getTime()).map((c) => {
                  const left = Math.round((c.contractEnd!.getTime() - today.getTime()) / 86400000);
                  return (
                    <tr key={c.id}>
                      <td className="py-2"><Link className="text-zinc-100 hover:underline" href={`/clientes/${c.id}?tab=cs`}>{c.name}</Link></td>
                      <td className={left < 0 ? "text-red-300" : left <= 30 ? "text-amber-300" : "text-zinc-300"}>{fmtDate(c.contractEnd)} ({left < 0 ? `vencido há ${-left}d` : `${left}d`})</td>
                      <td className="text-zinc-300">{brl(c.mrr)}</td>
                      <td><ClassBadge cls={c.health.cls} score={c.health.score} /></td>
                      <td className="text-xs text-zinc-400">{c.health.cls === "VERDE" ? "Resultados + proposta de continuidade com upgrade" : c.health.cls === "AMARELO" ? "Resolver o ponto de atenção antes de propor a renovação" : "Plano de recuperação primeiro, renovação depois"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === "expansao" && (
        <Card title="Clientes verdes com espaço para expansão (upsell, cross-sell, indicação)">
          {byCls("VERDE").length === 0 ? <Empty>Nenhum cliente verde ainda.</Empty> : (
            <ul className="divide-y divide-white/5 text-sm">
              {byCls("VERDE").sort((a, b) => b.health.score - a.health.score).map((c) => {
                const missing = ["SOCIAL_MEDIA", "TRAFEGO", "GMN", "LANDING_PAGE", "CQC"].filter((s) => !c.services.includes(s));
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                    <Link href={`/clientes/${c.id}?tab=cs`} className="w-56 truncate text-zinc-100 hover:underline">{c.name}</Link>
                    <ClassBadge cls="VERDE" score={c.health.score} />
                    <span className="text-xs text-zinc-400">{missing.length ? `Pode ofertar: ${missing.map((s) => SERVICES[s]?.label ?? s).join(", ")}` : "Já tem todos os serviços: pedir indicação e depoimento"}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "rotinas" && <Rotinas t0={t0} />}

      <div className="mt-8 grid gap-3 md:grid-cols-4">
        {CS_JOURNEY.map((j, i) => (
          <div key={j.key} className="rounded-xl border border-white/10 bg-[#141414] p-3">
            <div className="text-xs text-violet-300">{i + 1}. {j.label}</div>
            <div className="mt-1 text-xs text-zinc-400">{j.desc}</div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-zinc-600">Cores: {Object.values(HEALTH_CLASS).map((c) => `${c.label} ${c.min ? `≥ ${c.min}` : "< 50"}`).join(" · ")}.</p>
    </>
  );
}

function OnboardingTab({
  cards,
  cmap,
  today,
}: {
  cards: Awaited<ReturnType<typeof clientCards>>;
  cmap: Map<string, { id: string; onboardingCallAt: Date | null; kickoffAt: Date | null; onboardingRecord: unknown; plan15: unknown; startedAt: Date | null; status: string; createdAt: Date; checkinWeekday: number }>;
  today: Date;
}) {
  const list = cards.filter((c) => {
    const m = cmap.get(c.id);
    if (!m) return false;
    const start = m.startedAt ?? m.createdAt;
    return m.status === "ONBOARDING" || start >= addDays(today, -45);
  });
  if (!list.length) return <Empty>Nenhum cliente em onboarding (últimos 45 dias).</Empty>;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {list.map((c) => {
        const m = cmap.get(c.id)!;
        const rec = (m.onboardingRecord as Record<string, string> | null) ?? {};
        const recFilled = ONBOARDING_RECORD_FIELDS.filter((f) => rec[f.key]?.trim()).length;
        const plan = (m.plan15 as PlanItem[] | null) ?? [];
        const steps = [
          { label: "Call de onboarding agendada", ok: !!m.onboardingCallAt },
          { label: `Registro pós-onboarding (${recFilled}/${ONBOARDING_RECORD_FIELDS.length})`, ok: recFilled >= 4 },
          { label: "Kickoff feito", ok: !!m.kickoffAt },
          { label: `Plano de 15 dias (${plan.filter((p) => p.done).length}/${plan.length})`, ok: plan.length > 0 && plan.every((p) => p.done) },
          { label: `Check-in fixo: ${WEEKDAYS[m.checkinWeekday]}`, ok: true },
        ];
        const done = steps.filter((s) => s.ok).length;
        return (
          <Card key={c.id}>
            <div className="flex items-center justify-between">
              <Link href={`/clientes/${c.id}?tab=cs`} className="font-medium text-white hover:underline">{c.name}</Link>
              <span className="text-xs text-zinc-400">desde {fmtDate(m.startedAt ?? m.createdAt)}</span>
            </div>
            <div className="mt-2"><Progress value={done / steps.length} /></div>
            <ul className="mt-3 space-y-1 text-sm">
              {steps.map((s) => <li key={s.label} className={s.ok ? "text-emerald-300" : "text-zinc-400"}>{s.ok ? "✓" : "○"} {s.label}</li>)}
            </ul>
            <Link href={`/clientes/${c.id}?tab=cs`} className="mt-3 inline-block text-xs text-violet-300 hover:underline">Abrir onboarding do cliente →</Link>
          </Card>
        );
      })}
    </div>
  );
}

async function Rotinas({ t0 }: { t0: string }) {
  const keys = { d: `cs_diaria:${t0}`, w: `cs_semanal:${isoWeek(t0)}`, m: `cs_mensal:${monthKey()}` };
  const done = await getChecklists(Object.values(keys));
  const since = addDays(dayUTC(t0), -90);
  const churned = await prisma.client.findMany({
    where: { status: { in: ["PAUSADO", "ENCERRADO"] } },
    select: { id: true, name: true, status: true, notes: true, events: { where: { date: { gte: since } }, orderBy: { date: "desc" }, take: 1, select: { title: true, date: true } } },
  });
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title="Diária"><Checklist storeKey={keys.d} items={CS_ROUTINES.diaria} done={done[keys.d]} /></Card>
      <Card title="Semanal"><Checklist storeKey={keys.w} items={CS_ROUTINES.semanal} done={done[keys.w]} /></Card>
      <Card title="Mensal"><Checklist storeKey={keys.m} items={CS_ROUTINES.mensal} done={done[keys.m]} /></Card>
      <Card title="Revisão de churn (pausados e encerrados)" className="lg:col-span-3">
        {churned.length === 0 ? <Empty>Nenhum cliente pausado ou encerrado.</Empty> : (
          <ul className="divide-y divide-white/5 text-sm">
            {churned.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-3 py-2">
                <Link href={`/clientes/${c.id}?tab=cs`} className="w-56 text-zinc-100 hover:underline">{c.name}</Link>
                <span className="text-xs text-zinc-400">{c.status === "PAUSADO" ? "Pausado" : "Encerrado"}</span>
                <span className="text-xs text-zinc-500">{c.events[0] ? `${fmtDate(c.events[0].date)} · ${c.events[0].title}` : c.notes?.slice(0, 120) ?? "Sem motivo registrado: registrar na linha do tempo"}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
