import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { lookups } from "@/lib/os/data";
import { loadEditorialClients, loadScripts } from "@/lib/os/roteiroData";
import { periodStatus } from "@/lib/os/roteiro";
import { monthKey, monthLabel, shiftMonth, todayKey } from "@/lib/os/format";
import { Badge, Card, Empty, PageHeader, Tabs } from "@/components/os/ui";
import RoteiroWorkspace from "@/components/os/RoteiroWorkspace";
import { CreatePeriods, DistributeButton, EditorialProfileForm, PeriodQuick, PeriodRow } from "@/components/os/RoteiroForms";

export default async function RoteiroClientePage({ params, searchParams }: { params: { clientId: string }; searchParams: { mes?: string; tab?: string } }) {
  const client = await prisma.client.findUnique({ where: { id: params.clientId } });
  if (!client) notFound();
  const month = searchParams.mes ?? monthKey();
  const tab = searchParams.tab ?? "roteiros";
  const from = new Date(month + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const [periods, scripts, [editorial], { members }] = await Promise.all([
    prisma.editorialPeriod.findMany({ where: { clientId: client.id }, orderBy: { month: "asc" } }),
    loadScripts({ clientId: client.id, OR: [{ month }, { plannedDate: { gte: from, lt: to } }, { postDate: { gte: from, lt: to } }] }),
    loadEditorialClients([client.id]),
    lookups(),
  ]);
  const period = periods.find((p) => p.month === month);
  const ofMonth = scripts.filter((s) => s.month === month);
  const counts = await prisma.script.groupBy({ by: ["month"], where: { clientId: client.id }, _count: true });
  const countOf = (m: string) => counts.find((c) => c.month === m)?._count ?? 0;
  const st = period ? periodStatus(period, ofMonth.length, todayKey()) : null;
  const base = `/roteirizacao/${client.id}?mes=${month}`;

  return (
    <>
      <PageHeader
        title={client.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/roteirizacao?mes=${month}`} className="hover:text-white">← Roteirização</Link>
            <span>·</span>
            <Link href={`/clientes/${client.id}`} className="hover:text-white">ficha do cliente</Link>
            {client.instagram && <a className="hover:text-white" target="_blank" href={`https://instagram.com/${client.instagram.replace(/^@/, "")}`}>· {client.instagram}</a>}
          </span>
        }
        actions={
          <div className="flex items-center gap-1">
            <Link className="os-btn-ghost py-1" href={`/roteirizacao/${client.id}?mes=${shiftMonth(month, -1)}&tab=${tab}`}>←</Link>
            <span className="w-24 text-center text-sm text-white">{monthLabel(month)}</span>
            <Link className="os-btn-ghost py-1" href={`/roteirizacao/${client.id}?mes=${shiftMonth(month, 1)}&tab=${tab}`}>→</Link>
          </div>
        }
      />
      {period ? (
        <Card className="mb-4">
          <div className="flex flex-wrap items-center gap-3">
            {st && <Badge tone={st.color}>{st.label}</Badge>}
            <span className="text-sm text-zinc-300">{ofMonth.length}/{period.scriptsTarget} roteiros{period.title ? ` · ${period.title}` : ""}</span>
            <PeriodQuick p={period} />
            <span className="ml-auto"><DistributeButton clientId={client.id} /></span>
          </div>
          {period.briefing && <p className="mt-2 whitespace-pre-wrap text-xs text-zinc-400">{period.briefing}</p>}
        </Card>
      ) : (
        <div className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-200">
          Sem período em {monthLabel(month)}. <Link className="underline" href={`/roteirizacao/${client.id}?mes=${month}&tab=periodos`}>Criar períodos</Link> para definir meta e prazo.
        </div>
      )}
      <Tabs
        items={[
          { key: "roteiros", label: `Roteiros (${ofMonth.length})` },
          { key: "periodos", label: "Períodos" },
          { key: "perfil", label: "Perfil e briefing" },
        ]}
        active={tab}
        base={base}
      />
      {tab === "roteiros" && (
        <Suspense>
          <RoteiroWorkspace scripts={scripts} clients={editorial ? [editorial] : []} members={members.map((m) => ({ id: m.id, name: m.name }))} month={month} fixedClientId={client.id} initialView="lista" views={["lista", "producao", "calendario", "semanas"]} />
        </Suspense>
      )}
      {tab === "periodos" && (
        <div className="space-y-4">
          <Card title="Criar períodos">
            <CreatePeriods clientId={client.id} defaults={{ startMonth: month, scriptsTarget: client.scriptsPerMonth, deadlineDay: client.scriptDeadlineDay }} />
          </Card>
          <Card title="Períodos do cliente">
            {periods.length === 0 ? <Empty>Nenhum período.</Empty> : (
              <div className="space-y-2">
                {periods.map((p) => (
                  <PeriodRow
                    key={p.id}
                    count={countOf(p.month)}
                    p={{ ...p, scriptDeadline: p.scriptDeadline?.toISOString().slice(0, 10) ?? null, productionDeadline: p.productionDeadline?.toISOString().slice(0, 10) ?? null }}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
      {tab === "perfil" && (
        <Card title="Perfil editorial (alimenta o prompt e as regras do calendário)">
          <EditorialProfileForm
            clientId={client.id}
            initial={{
              audience: client.audience, toneOfVoice: client.toneOfVoice, editorialLines: client.editorialLines, procedures: client.procedures,
              promptBase: client.promptBase, scriptsPerMonth: client.scriptsPerMonth, postsPerWeek: client.postsPerWeek,
              scriptDeadlineDay: client.scriptDeadlineDay, instagram: client.instagram, segment: client.segment, city: client.city,
            }}
          />
        </Card>
      )}
    </>
  );
}
