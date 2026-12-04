import Link from "next/link";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { lookups } from "@/lib/os/data";
import { loadEditorialClients, loadScripts } from "@/lib/os/roteiroData";
import { CAPTURE, effectiveDate, periodStatus, STAGE_ORDER, type StageKey } from "@/lib/os/roteiro";
import { addDays, dayUTC, fmtDate, monthKey, monthLabel, shiftMonth, todayKey } from "@/lib/os/format";
import { Badge, Card, Empty, PageHeader, Progress, Stat, Tabs } from "@/components/os/ui";
import RoteiroWorkspace, { StageBadge, type View } from "@/components/os/RoteiroWorkspace";
import { ChargeMessage, PeriodQuick } from "@/components/os/RoteiroForms";

export default async function RoteirizacaoPage({ searchParams }: { searchParams: { mes?: string; tab?: string } }) {
  const month = searchParams.mes ?? monthKey();
  const tab = searchParams.tab ?? "clientes";
  const t0 = todayKey();
  const from = new Date(month + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);

  const [periods, scripts, clients, { members }] = await Promise.all([
    prisma.editorialPeriod.findMany({ where: { month }, include: { client: { select: { id: true, name: true, color: true, status: true, services: true } } } }),
    loadScripts({ OR: [{ month }, { plannedDate: { gte: from, lt: to } }, { postDate: { gte: from, lt: to } }] }),
    loadEditorialClients(),
    lookups(),
  ]);
  const ofMonth = scripts.filter((s) => s.month === month);
  const countBy = (cid: string) => ofMonth.filter((s) => s.clientId === cid).length;
  const statuses = periods.map((p) => ({ p, st: periodStatus(p, countBy(p.clientId), t0) }));
  const order = { vermelho: 0, amarelo: 1, neutro: 2, verde: 3 } as Record<string, number>;
  statuses.sort((a, b) => order[a.st.key] - order[b.st.key] || a.p.client.name.localeCompare(b.p.client.name));
  const withoutPeriod = clients.filter((c) => !periods.some((p) => p.clientId === c.id));
  const late = statuses.filter((s) => s.st.key === "vermelho").length;
  const totalTarget = periods.reduce((s, p) => s + p.scriptsTarget, 0);
  const noDate = ofMonth.filter((s) => !effectiveDate(s)).length;
  const capPending = periods.filter((p) => p.hasVideo && p.captureStatus === "AGUARDANDO").length;

  const tabs = [
    { key: "clientes", label: "Clientes do mês" },
    { key: "producao", label: "Produção" },
    { key: "calendario", label: "Calendário" },
    { key: "semanas", label: "Semanas" },
    { key: "lista", label: "Lista" },
    { key: "relatorio", label: "Relatório" },
  ];

  return (
    <>
      <PageHeader
        title="Roteirização"
        subtitle="Roteiros, calendário e produção de conteúdo de todos os clientes. Uma etapa só por roteiro, do roteiro à publicação."
        actions={
          <div className="flex items-center gap-1">
            <Link className="os-btn-ghost py-1" href={`/roteirizacao?mes=${shiftMonth(month, -1)}&tab=${tab}`}>←</Link>
            <span className="w-24 text-center text-sm text-white">{monthLabel(month)}</span>
            <Link className="os-btn-ghost py-1" href={`/roteirizacao?mes=${shiftMonth(month, 1)}&tab=${tab}`}>→</Link>
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Roteiros do mês" value={`${ofMonth.length}/${totalTarget}`} hint={`${periods.length} cliente(s) com período no mês`} />
        <Stat label="Clientes atrasados" value={late} tone={late ? "bad" : "good"} hint="prazo do roteiro vencido sem bater a meta" />
        <Stat label="Sem data no calendário" value={noDate} tone={noDate ? "warn" : undefined} />
        <Stat label="Captações pendentes" value={capPending} tone={capPending ? "warn" : undefined} />
        <Stat label="Prontos ou publicados" value={ofMonth.filter((s) => STAGE_ORDER[s.stage as StageKey] >= STAGE_ORDER.PRONTO_PROGRAMAR).length} />
      </div>
      <Tabs items={tabs} active={tab} base={`/roteirizacao?mes=${month}`} />

      {tab === "clientes" && (
        <div className="space-y-4">
          {statuses.length === 0 ? (
            <Empty>Nenhum cliente com período em {monthLabel(month)}. Crie os períodos na página de cada cliente.</Empty>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {statuses.map(({ p, st }) => {
                const mine = ofMonth.filter((s) => s.clientId === p.clientId);
                const videos = mine.filter((s) => s.type === "VIDEO").length;
                const artes = mine.length - videos;
                const ready = mine.filter((s) => STAGE_ORDER[s.stage as StageKey] >= STAGE_ORDER.PRONTO_PROGRAMAR).length;
                return (
                  <Card key={p.id}>
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/roteirizacao/${p.clientId}?mes=${month}`} className="font-medium text-white hover:underline">
                        <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: p.client.color || "#a78bfa" }} />
                        {p.client.name}
                      </Link>
                      <Badge tone={st.color}>{st.label}</Badge>
                    </div>
                    {p.title && <div className="mt-0.5 text-xs text-zinc-400">{p.title}</div>}
                    <div className="mt-3 flex justify-between text-xs text-zinc-400">
                      <span>Roteiros {mine.length}/{p.scriptsTarget} · 🎬 {videos} · 🎨 {artes}</span>
                      <span>prazo {fmtDate(p.scriptDeadline)}</span>
                    </div>
                    <div className="mt-1"><Progress value={mine.length / Math.max(1, p.scriptsTarget)} tone={st.key === "verde" ? "bg-emerald-400" : st.key === "vermelho" ? "bg-red-400" : "bg-violet-400"} /></div>
                    <div className="mt-1 text-[11px] text-zinc-500">{ready} pronto(s) para programar ou publicados</div>
                    <div className="mt-3"><PeriodQuick p={p} /></div>
                  </Card>
                );
              })}
            </div>
          )}
          {withoutPeriod.length > 0 && (
            <Card title={`Sem período em ${monthLabel(month)}`}>
              <div className="flex flex-wrap gap-2">
                {withoutPeriod.map((c) => (
                  <Link key={c.id} href={`/roteirizacao/${c.id}?tab=periodos`} className="rounded-md border border-white/10 px-2 py-1 text-xs text-zinc-300 hover:border-white/30">
                    {c.name} → criar período
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {["producao", "calendario", "semanas", "lista"].includes(tab) && (
        <Suspense>
          <RoteiroWorkspace scripts={tab === "producao" || tab === "lista" ? ofMonth : scripts} clients={clients} members={members.map((m) => ({ id: m.id, name: m.name }))} month={month} initialView={tab as View} views={[tab as View]} />
        </Suspense>
      )}

      {tab === "relatorio" && <Relatorio month={month} />}
      <p className="mt-6 text-xs text-zinc-600">Captação: {Object.values(CAPTURE).map((c) => c.label).join(" → ")} (clique no selo do card para avançar).</p>
    </>
  );
}

async function Relatorio({ month }: { month: string }) {
  const t0 = todayKey();
  const today = dayUTC(t0);
  const [next30, pending, lateScripts] = await Promise.all([
    loadScripts({ OR: [{ plannedDate: { gte: today, lte: addDays(today, 30) } }, { postDate: { gte: today, lte: addDays(today, 30) } }] }),
    loadScripts({ plannedDate: null, postDate: null, stage: { not: "CONCLUIDO" } }),
    loadScripts({ scriptDeadline: { lt: today }, stage: { in: ["PRE_ROTEIRO", "ROTEIRIZACAO"] } }),
  ]);
  const byClient: Record<string, typeof pending> = {};
  for (const s of pending) (byClient[s.clientName] ??= []).push(s);
  next30.sort((a, b) => effectiveDate(a)!.localeCompare(effectiveDate(b)!));
  const notReadySoon = next30.filter((s) => {
    const d = effectiveDate(s)!;
    return d <= addDays(today, 7).toISOString().slice(0, 10) && STAGE_ORDER[s.stage as StageKey] < STAGE_ORDER.PRONTO_PROGRAMAR;
  });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Próximos 30 dias">
        {next30.length === 0 ? <Empty>Nada previsto.</Empty> : (
          <ul className="divide-y divide-white/5 text-sm">
            {next30.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5">
                <span className="w-12 text-xs text-zinc-400">{effectiveDate(s)!.slice(8)}/{effectiveDate(s)!.slice(5, 7)}</span>
                <span className="flex-1 truncate text-zinc-200">{s.clientName} · {s.type === "ARTE" ? "🎨" : "🎬"} {s.title ?? "Sem título"}</span>
                <StageBadge stage={s.stage} />
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="space-y-4">
        <Card title="⏰ Próximos 7 dias e ainda não prontos">
          {notReadySoon.length === 0 ? <Empty>Tudo certo para a semana.</Empty> : (
            <ul className="space-y-1 text-sm">
              {notReadySoon.map((s) => (
                <li key={s.id} className="flex justify-between gap-2 text-red-200">
                  <span className="truncate">{s.clientName} · {s.title ?? "Sem título"}</span>
                  <span className="text-xs">{effectiveDate(s)!.slice(8)}/{effectiveDate(s)!.slice(5, 7)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title={`🚨 Roteiros com prazo vencido (${lateScripts.length})`} action={<ChargeMessage />}>
          {lateScripts.length === 0 ? <Empty>Nenhum.</Empty> : (
            <ul className="space-y-1 text-sm">
              {lateScripts.map((s) => (
                <li key={s.id} className="flex justify-between gap-2"><span className="truncate text-zinc-200">{s.clientName} · {s.title ?? "Sem título"}</span><span className="text-xs text-red-300">{s.scriptDeadline?.slice(8)}/{s.scriptDeadline?.slice(5, 7)}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Roteiros sem previsão de postagem">
          {Object.keys(byClient).length === 0 ? <Empty>Todos com data.</Empty> : (
            <ul className="space-y-1 text-sm">
              {Object.entries(byClient).map(([c, list]) => (
                <li key={c} className="flex justify-between">
                  <Link href={`/roteirizacao/${list[0].clientId}?mes=${month}`} className="text-zinc-200 hover:underline">{c}</Link>
                  <span className="text-xs text-amber-300">{list.length} sem data → distribuir</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
