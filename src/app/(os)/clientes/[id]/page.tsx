import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/os/session";
import { lookups } from "@/lib/os/data";
import { loadTasks } from "@/lib/os/tasks";
import { clientCards, contractEnd } from "@/lib/os/insights";
import { adTotalsByAccount, cqcByEvent, dailySeries, sumTotals, toolMetrics } from "@/lib/os/metrics";
import { addDays, brl, dayUTC, fmtDate, num, pct, startOfMonthUTC, todayKey } from "@/lib/os/format";
import { CLIENT_STATUS, CONTENT_STATUS, EVENT_TYPES, GOAL_METRICS, SERVICES, TASK_TYPES } from "@/lib/os/constants";
import { Badge, Card, Delta, Empty, PageHeader, Progress, Stat, Table, Tabs } from "@/components/os/ui";
import { AreaChart } from "@/components/os/charts";
import TaskBoard from "@/components/os/TaskBoard";
import { ClassBadge, HealthDims } from "@/components/os/HealthDims";
import InstagramLink from "@/components/os/InstagramLink";
import { allResults, instagramSeries, topPosts } from "@/lib/os/results";
import { CheckinButton, CsOnboardingForm, PlanCheck, type CheckinDTO } from "@/components/os/CsForms";
import type { PlanItem } from "@/app/(os)/pantActions";
import { CHECKIN_QUESTIONS, CHURN_LABEL, HEALTH_CLASS, HEALTH_DIMS, WEEKDAYS } from "@/lib/os/pant";
import { ClientSettings, ContractForm, DeleteEventButton, EventForm, GoalEditor, RunOnboardingButton } from "@/components/os/ClientForms";

export default async function ClientePage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const user = await requireUser();
  const isAdmin = user.role === "ADMIN";
  const tab = searchParams.tab ?? "visao";
  const client = await prisma.client.findUnique({
    where: { id: params.id },
    include: {
      owner: true,
      goals: true,
      adAccounts: true,
      contracts: { orderBy: { startDate: "desc" } },
      leads: { take: 1, orderBy: { createdAt: "asc" } },
    },
  });
  if (!client) notFound();
  const card = (await clientCards({ includeInactive: true })).find((c) => c.id === client.id)!;
  const tabs = [
    { key: "visao", label: "Visão geral" },
    { key: "timeline", label: "Linha do tempo" },
    { key: "tarefas", label: "Tarefas" },
    { key: "resultados", label: "Resultados" },
    { key: "cs", label: "Sucesso do cliente" },
    ...(isAdmin ? [{ key: "financeiro", label: "Financeiro" }] : []),
    { key: "config", label: "Configurações" },
  ];

  return (
    <>
      <PageHeader
        title={client.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={CLIENT_STATUS[client.status]?.color}>{CLIENT_STATUS[client.status]?.label ?? client.status}</Badge>
            {client.services.map((s) => <Badge key={s} tone="violet">{SERVICES[s]?.label ?? s}</Badge>)}
            {client.segment && <span>{client.segment}</span>}
            {client.city && <span>· {client.city}</span>}
            {client.owner && <span>· resp. {client.owner.nickname || client.owner.name}</span>}
          </span>
        }
        actions={
          <>
            {client.instagram && <a className="os-btn-ghost" target="_blank" href={`https://instagram.com/${client.instagram.replace(/^@/, "")}`}>Instagram</a>}
            {client.driveFolderUrl && <a className="os-btn-ghost" target="_blank" href={client.driveFolderUrl}>Drive</a>}
            <Link className="os-btn-ghost" href={`/admin/clients/${client.id}`}>Aprovação</Link>
          </>
        }
      />
      <Tabs items={tabs} active={tab} base={`/clientes/${client.id}`} />
      {tab === "visao" && <Visao clientId={client.id} card={card} client={client} isAdmin={isAdmin} />}
      {tab === "timeline" && <Timeline clientId={client.id} />}
      {tab === "tarefas" && <Tarefas clientId={client.id} />}
      {tab === "resultados" && <InstagramBlock clientId={client.id} instagram={client.instagram} igUserId={client.igUserId} />}
      {tab === "resultados" && <Resultados clientId={client.id} accountIds={client.adAccounts.map((a) => a.id)} datasets={client.adAccounts.filter((a) => a.datasetId).map((a) => a.datasetId!)} goals={client.goals} />}
      {tab === "cs" && <Sucesso clientId={client.id} name={client.name} card={card} />}
      {tab === "financeiro" && isAdmin && <Financeiro clientId={client.id} services={client.services} />}
      {tab === "config" && <Config clientId={client.id} />}
    </>
  );
}

type FullClient = NonNullable<Awaited<ReturnType<typeof prisma.client.findUnique>>> & {
  goals: { id: string; metric: string; target: number; manualCurrent: number | null }[];
  contracts: { id: string; monthlyValue: unknown; startDate: Date; months: number; status: string }[];
  leads: { channel: string; createdAt: Date }[];
};

async function Visao({ clientId, card, client, isAdmin }: { clientId: string; card: Awaited<ReturnType<typeof clientCards>>[number]; client: FullClient; isAdmin: boolean }) {
  const today = dayUTC(todayKey());
  const [onbTasks, nextTasks, posts] = await Promise.all([
    prisma.task.findMany({ where: { clientId, source: "ONBOARDING", parentId: null }, select: { title: true, status: true, subtasks: { select: { status: true } } } }),
    prisma.task.findMany({
      where: { clientId, status: { notIn: ["CONCLUIDO", "BACKLOG"] }, subtasks: { none: {} } },
      orderBy: { dueDate: { sort: "asc", nulls: "last" } },
      take: 8,
      include: { assignee: { select: { name: true, nickname: true } } },
    }),
    prisma.contentItem.findMany({
      where: { clientId, scheduledDate: { gte: today, lt: addDays(today, 14) } },
      orderBy: { scheduledDate: "asc" },
      select: { id: true, title: true, contentType: true, scheduledDate: true, status: true, groupId: true },
    }),
  ]);
  const uniquePosts = posts.filter((p, i) => posts.findIndex((x) => (x.groupId ?? x.id) === (p.groupId ?? p.id)) === i);
  const active = client.contracts.find((c) => c.status === "ATIVO");
  const onbDone = onbTasks.reduce((s, t) => s + t.subtasks.filter((x) => x.status === "CONCLUIDO").length, 0);
  const onbTotal = onbTasks.reduce((s, t) => s + t.subtasks.length, 0);

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="grid grid-cols-2 gap-3 xl:col-span-3 md:grid-cols-4">
        <Stat label="Saúde do cliente" value={card.health.score} tone={card.health.level === "ok" ? "good" : card.health.level === "risco" ? "bad" : "warn"} hint={card.health.flags[0]?.text ?? "tudo em dia"} />
        <Stat label="Tarefas abertas" value={card.openTasks} hint={card.overdueTasks ? `${card.overdueTasks} atrasadas` : "nenhuma atrasada"} tone={card.overdueTasks ? "bad" : undefined} />
        <Stat label="Anúncios (7 dias)" value={card.ads7 ? brl(card.ads7.spend) : "—"} hint={card.ads7 ? `${num(card.ads7.results)} resultados · ${card.ads7.cpr ? brl(card.ads7.cpr) : "—"} cada` : "sem conta vinculada"} />
        <Stat label={isAdmin ? "Contrato" : "Cliente desde"} value={isAdmin && active ? brl(Number(active.monthlyValue)) : fmtDate(client.startedAt ?? client.createdAt, true)} hint={active ? `até ${fmtDate(contractEnd(active), true)}` : client.leads[0] ? `veio por ${client.leads[0].channel.toLowerCase()}` : undefined} />
      </div>

      {client.status === "ONBOARDING" || onbTotal > 0 ? (
        <Card title="Onboarding" className="xl:col-span-1">
          {onbTotal === 0 ? (
            <>
              <p className="text-sm text-zinc-400 mb-3">Ainda não há tarefas de onboarding para este cliente.</p>
              <RunOnboardingButton clientId={clientId} />
            </>
          ) : (
            <>
              <div className="flex justify-between text-sm mb-1">
                <span className="text-zinc-300">{onbDone} de {onbTotal} etapas</span>
                <span className="text-zinc-400">{pct(onbDone / onbTotal)}</span>
              </div>
              <Progress value={onbDone / onbTotal} tone="bg-violet-400" />
              <ul className="mt-3 space-y-1 text-sm">
                {onbTasks.map((t) => (
                  <li key={t.title} className="flex justify-between">
                    <span className={t.status === "CONCLUIDO" ? "text-zinc-500 line-through" : "text-zinc-300"}>{t.title.replace(/^\[.*?\]\s*/, "")}</span>
                    <span className="text-xs text-zinc-500">{t.subtasks.filter((s) => s.status === "CONCLUIDO").length}/{t.subtasks.length}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      ) : null}

      <Card title="Pontos de atenção">
        {card.health.flags.length === 0 ? <Empty>Nenhum alerta.</Empty> : (
          <ul className="space-y-2 text-sm">
            {card.health.flags.map((f) => <li key={f.text} className="text-amber-200">• {f.text} <span className="text-zinc-600">(-{f.weight})</span></li>)}
          </ul>
        )}
      </Card>

      <Card title="Metas mensais do contrato">
        <GoalEditor clientId={clientId} goals={client.goals} />
      </Card>

      <Card title="Próximas tarefas" href={`/clientes/${clientId}?tab=tarefas`} className="xl:col-span-2">
        {nextTasks.length === 0 ? <Empty>Nenhuma tarefa aberta.</Empty> : (
          <ul className="divide-y divide-white/5">
            {nextTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
                <span>{TASK_TYPES[t.type]?.icon}</span>
                <Link href={`/esteira?task=${t.id}`} className="flex-1 truncate text-zinc-200 hover:text-white">{t.title}</Link>
                <span className="text-xs text-zinc-500">{t.assignee?.nickname || t.assignee?.name || "sem resp."}</span>
                <span className={`text-xs ${t.dueDate && t.dueDate < today ? "text-red-300" : "text-zinc-400"}`}>{fmtDate(t.dueDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Conteúdo dos próximos 14 dias">
        {uniquePosts.length === 0 ? <Empty>{client.services.includes("SOCIAL_MEDIA") ? "Nenhum post previsto. Regra BRJ: semana seguinte pronta até quinta." : "—"}</Empty> : (
          <ul className="space-y-1.5 text-sm">
            {uniquePosts.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span className="truncate text-zinc-300">{p.title ?? p.contentType}</span>
                <span className="text-xs text-zinc-500 whitespace-nowrap">{fmtDate(p.scheduledDate)} · {CONTENT_STATUS[p.status] ?? p.status.toLowerCase()}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {client.notes && (
        <Card title="Observações" className="xl:col-span-3">
          <p className="text-sm text-zinc-300 whitespace-pre-wrap">{client.notes}</p>
        </Card>
      )}
    </div>
  );
}

async function Timeline({ clientId }: { clientId: string }) {
  const today = dayUTC(todayKey());
  const [events, published, upcoming, contracts] = await Promise.all([
    prisma.clientEvent.findMany({ where: { clientId }, orderBy: { date: "desc" }, take: 200 }),
    prisma.contentItem.findMany({
      where: { clientId, postedAt: { not: null } },
      orderBy: { postedAt: "desc" },
      take: 60,
      select: { id: true, title: true, contentType: true, postedAt: true, groupId: true },
    }),
    prisma.task.findMany({
      where: { clientId, status: { not: "CONCLUIDO" }, parentId: null, dueDate: { gte: today, lte: addDays(today, 30) } },
      orderBy: { dueDate: "asc" },
      take: 12,
    }),
    prisma.contract.findMany({ where: { clientId, status: "ATIVO" } }),
  ]);
  const seen = new Set<string>();
  const posts = published.filter((p) => {
    const k = p.groupId ?? p.id;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  type Item = { id: string; date: Date; icon: string; title: string; desc?: string | null; link?: string | null; tone: string; deletable?: boolean };
  const past: Item[] = [
    ...events.map((e) => ({
      id: e.id,
      date: e.date,
      icon: EVENT_TYPES[e.type]?.icon ?? "•",
      title: e.title,
      desc: e.description,
      link: e.link,
      tone: e.type === "ALERTA" ? "text-amber-200" : e.type === "MARCO" || e.type === "CONTRATO" ? "text-violet-200" : "text-zinc-200",
      deletable: e.source === "MANUAL",
    })),
    ...posts.map((p) => ({ id: "p" + p.id, date: p.postedAt!, icon: "🎞️", title: `Publicado: ${p.title ?? p.contentType}`, tone: "text-zinc-300" })),
  ].sort((a, b) => b.date.getTime() - a.date.getTime());
  const future: Item[] = [
    ...upcoming.map((t) => ({ id: t.id, date: t.dueDate!, icon: TASK_TYPES[t.type]?.icon ?? "•", title: t.title, tone: "text-zinc-300", link: `/esteira?task=${t.id}` })),
    ...contracts.map((c) => ({ id: "c" + c.id, date: contractEnd(c), icon: "📝", title: "Fim do contrato (renovação)", tone: "text-violet-200" })),
  ]
    .filter((i) => i.date >= today)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const Row = ({ i, faded }: { i: Item; faded?: boolean }) => (
    <li className={`relative pl-8 pb-5 ${faded ? "opacity-70" : ""}`}>
      <span className="absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-[#1a1a1a] text-xs">{i.icon}</span>
      <div className="text-xs text-zinc-500">{fmtDate(i.date, true)}</div>
      <div className={`text-sm ${i.tone}`}>
        {i.link ? <a href={i.link} target={i.link.startsWith("/") ? undefined : "_blank"} className="hover:underline">{i.title}</a> : i.title}
      </div>
      {i.desc && <div className="text-xs text-zinc-400 mt-0.5 whitespace-pre-wrap">{i.desc}</div>}
      {i.deletable && <DeleteEventButton id={i.id} />}
    </li>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <EventForm clientId={clientId} />
        <Card title="Histórico">
          {past.length === 0 ? <Empty>Sem eventos ainda.</Empty> : (
            <ul className="relative border-l border-white/10 ml-3 pl-0">{past.map((i) => <Row key={i.id} i={i} />)}</ul>
          )}
        </Card>
      </div>
      <Card title="Próximos 30 dias">
        {future.length === 0 ? <Empty>Nada agendado.</Empty> : <ul className="relative border-l border-dashed border-white/10 ml-3">{future.map((i) => <Row key={i.id} i={i} faded />)}</ul>}
      </Card>
    </div>
  );
}

async function Tarefas({ clientId }: { clientId: string }) {
  const since = addDays(dayUTC(todayKey()), -30);
  const [{ members, clients }, tasks] = await Promise.all([
    lookups(),
    loadTasks({ clientId, OR: [{ status: { not: "CONCLUIDO" } }, { completedAt: { gte: since } }] }),
  ]);
  return (
    <Suspense>
      <TaskBoard
        tasks={tasks}
        members={members.map((m) => ({ id: m.id, name: m.name, color: m.color }))}
        clients={clients.map((c) => ({ id: c.id, name: c.name }))}
        fixedClientId={clientId}
        defaultView="lista"
      />
    </Suspense>
  );
}

async function Resultados({ clientId, accountIds, datasets, goals }: { clientId: string; accountIds: string[]; datasets: string[]; goals: { metric: string; target: number; manualCurrent: number | null }[] }) {
  const today = dayUTC(todayKey());
  const monthStart = startOfMonthUTC();
  const [cur, prev, month, spendS, leadsS, convS, tools, ...cqc] = await Promise.all([
    adTotalsByAccount(addDays(today, -30), addDays(today, -1), accountIds),
    adTotalsByAccount(addDays(today, -60), addDays(today, -31), accountIds),
    adTotalsByAccount(monthStart, today, accountIds),
    dailySeries({ source: "META_ADS", metric: "spend", days: 30, accountIds }),
    dailySeries({ source: "META_ADS", metric: "leads", days: 30, accountIds }),
    dailySeries({ source: "META_ADS", metric: "conversas", days: 30, accountIds }),
    toolMetrics(clientId, 30),
    ...datasets.map((d) => Promise.all([cqcByEvent(d, addDays(today, -7), today), cqcByEvent(d, addDays(today, -30), today)])),
  ]);
  const c = sumTotals(Object.values(cur));
  const p = sumTotals(Object.values(prev));
  const m = sumTotals(Object.values(month));
  const goalCurrent = (metric: string): number | null =>
    metric === "LEADS" ? m.leads : metric === "CONVERSAS" ? m.conversas : metric === "CPL" ? m.cpr : metric === "ROAS" ? (m.spend ? m.revenue / m.spend : null) : null;

  if (!accountIds.length && !datasets.length && !tools.length && !goals.length)
    return <div className="mt-4"><Empty>Nenhuma conta de anúncio, CQC ou ferramenta do Windsor conectada. Vincule em Anúncios e CQC ou em Configurações.</Empty></div>;

  return (
    <div className="space-y-4">
      {goals.length > 0 && (
        <Card title="Metas do mês">
          <div className="grid gap-4 md:grid-cols-3">
            {goals.map((g) => {
              const cur = g.manualCurrent ?? goalCurrent(g.metric);
              const meta = GOAL_METRICS[g.metric];
              const ratio = cur == null ? 0 : meta?.direction === "MENOR_MELHOR" ? (cur ? g.target / cur : 0) : cur / g.target;
              return (
                <div key={g.metric}>
                  <div className="flex justify-between text-sm">
                    <span className="text-zinc-300">{meta?.label ?? g.metric}</span>
                    <span className="tabular-nums text-white">
                      {cur == null ? "—" : meta?.unit === "brl" ? brl(cur) : num(cur, 1)} / {meta?.unit === "brl" ? brl(g.target) : num(g.target)}
                    </span>
                  </div>
                  <div className="mt-1"><Progress value={ratio} tone={ratio >= 1 ? "bg-emerald-400" : ratio >= 0.7 ? "bg-amber-400" : "bg-red-400"} /></div>
                  {cur == null && <div className="text-[11px] text-zinc-500 mt-1">Sem fonte automática: informe o valor atual na meta.</div>}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {accountIds.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Investido (30d)" value={brl(c.spend)} hint={<Delta cur={c.spend} prev={p.spend} />} />
            <Stat label="Leads" value={num(c.leads)} hint={<Delta cur={c.leads} prev={p.leads} />} />
            <Stat label="Conversas" value={num(c.conversas)} hint={<Delta cur={c.conversas} prev={p.conversas} />} />
            <Stat label="Custo por resultado" value={c.cpr ? brl(c.cpr) : "—"} hint={<Delta cur={c.cpr} prev={p.cpr} inverse />} />
            <Stat label="CTR" value={pct(c.ctr, 2)} hint={`${num(c.impressions)} impressões`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Investimento por dia (30d)">
              <AreaChart points={spendS.map((x) => ({ label: x.date.slice(8, 10) + "/" + x.date.slice(5, 7), value: x.value }))} color="#a78bfa" format={(n) => brl(n)} />
            </Card>
            <Card title="Resultados por dia (leads + conversas)">
              <AreaChart points={leadsS.map((x, i) => ({ label: x.date.slice(8, 10) + "/" + x.date.slice(5, 7), value: x.value + (convS[i]?.value ?? 0) }))} color="#34d399" />
            </Card>
          </div>
        </>
      )}

      {datasets.map((d, i) => {
        const [w, mo] = cqc[i] as [Record<string, number>, Record<string, number>];
        const evs = Object.keys(mo).sort((a, b) => (mo[b] ?? 0) - (mo[a] ?? 0));
        return (
          <Card key={d} title={`CQC · conjunto de dados ${d}`}>
            {evs.length === 0 ? <Empty>Nenhum evento recebido nos últimos 30 dias (confira a instalação).</Empty> : (
              <Table head={["Evento", "7 dias", "30 dias"]}>
                {evs.map((e) => (
                  <tr key={e}>
                    <td className="py-1.5 text-zinc-200">{e}</td>
                    <td className="tabular-nums text-zinc-300">{num(w[e] ?? 0)}</td>
                    <td className="tabular-nums text-zinc-300">{num(mo[e] ?? 0)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        );
      })}

      {tools.length > 0 && (
        <Card title="Outras ferramentas (Windsor) · 30 dias">
          <Table head={["Fonte", "Métrica", "Soma", "Máximo"]}>
            {tools.map((t) => (
              <tr key={t.source + t.metric}>
                <td className="py-1.5 text-zinc-400">{t.source.replace("WINDSOR_", "").toLowerCase()}</td>
                <td className="text-zinc-200">{t.metric}</td>
                <td className="tabular-nums text-zinc-300">{num(t.sum, 1)}</td>
                <td className="tabular-nums text-zinc-300">{num(t.max, 1)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </div>
  );
}

async function Financeiro({ clientId, services }: { clientId: string; services: string[] }) {
  const [contracts, invoices, paid] = await Promise.all([
    prisma.contract.findMany({ where: { clientId }, orderBy: { startDate: "desc" } }),
    prisma.invoice.findMany({ where: { clientId }, orderBy: { dueDate: "desc" }, take: 24 }),
    prisma.transaction.aggregate({ where: { clientId, type: "ENTRADA" }, _sum: { amount: true } }),
  ]);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Total já recebido (LTV)" value={brl(Number(paid._sum.amount ?? 0))} />
        <Stat label="Cobranças em atraso" value={invoices.filter((i) => i.status === "ATRASADO").length} tone={invoices.some((i) => i.status === "ATRASADO") ? "bad" : "good"} />
        <Stat label="Contratos" value={contracts.length} />
      </div>
      <Card title="Contratos">
        <div className="space-y-4">
          {contracts.map((c) => (
            <div key={c.id} className="rounded-lg border border-white/10 p-3">
              <div className="text-xs text-zinc-500 mb-2">Termina em {fmtDate(contractEnd(c), true)}</div>
              <ContractForm
                clientId={clientId}
                services={services}
                contract={{ id: c.id, monthlyValue: Number(c.monthlyValue), startDate: c.startDate.toISOString().slice(0, 10), months: c.months, billingDay: c.billingDay, paymentMethod: c.paymentMethod, status: c.status, fileUrl: c.fileUrl }}
              />
            </div>
          ))}
          <div className="rounded-lg border border-dashed border-white/10 p-3">
            <div className="text-xs text-zinc-500 mb-2">Novo contrato / renovação</div>
            <ContractForm clientId={clientId} services={services} />
          </div>
        </div>
      </Card>
      <Card title="Cobranças" href="/financeiro?tab=cobrancas">
        <Table head={["Competência", "Vencimento", "Valor", "Status", "Pago em"]}>
          {invoices.map((i) => (
            <tr key={i.id}>
              <td className="py-1.5 text-zinc-300">{i.competence}</td>
              <td className="text-zinc-300">{fmtDate(i.dueDate, true)}</td>
              <td className="tabular-nums text-zinc-200">{brl(Number(i.amount))}</td>
              <td><Badge tone={i.status === "PAGO" ? "emerald" : i.status === "ATRASADO" ? "red" : "amber"}>{i.status.toLowerCase()}</Badge></td>
              <td className="text-zinc-400">{fmtDate(i.paidAt, true)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

async function Config({ clientId }: { clientId: string }) {
  const [client, { members }, adAccounts] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId } }),
    lookups(),
    prisma.adAccount.findMany({ where: { isAgency: false }, orderBy: { name: "asc" } }),
  ]);
  return (
    <ClientSettings
      client={{
        id: client.id, name: client.name, code: client.code, aliases: client.aliases, segment: client.segment, city: client.city,
        instagram: client.instagram, site: client.site, email: client.email, whatsapp: client.whatsapp, color: client.color,
        services: client.services, ownerId: client.ownerId, driveFolderUrl: client.driveFolderUrl, whatsappGroup: client.whatsappGroup,
        notes: client.notes, status: client.status, tools: client.tools,
      }}
      members={members}
      adAccounts={adAccounts.map((a) => ({ id: a.id, name: a.name, clientId: a.clientId, datasetId: a.datasetId, paymentType: a.paymentType, balanceRef: a.balanceRef != null ? Number(a.balanceRef) : null }))}
    />
  );
}

async function Sucesso({ clientId, name, card }: { clientId: string; name: string; card: Awaited<ReturnType<typeof clientCards>>[number] }) {
  const [c, checkins] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { onboardingCallAt: true, kickoffAt: true, checkinWeekday: true, onboardingRecord: true, plan15: true } }),
    prisma.clientCheckin.findMany({ where: { clientId }, orderBy: { weekOf: "desc" }, take: 12 }),
  ]);
  const plan = (c.plan15 as PlanItem[] | null) ?? [];
  const dto = (k: (typeof checkins)[number]): CheckinDTO => ({ ...(k as unknown as CheckinDTO), weekOf: k.weekOf.toISOString().slice(0, 10) });
  const h = card.health;
  const localDT = (d: Date | null) => (d ? new Date(d.getTime() - 3 * 3600000).toISOString().slice(0, 16) : null);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Health score (Pant)">
          <div className="mb-3 flex items-center gap-2">
            <ClassBadge cls={h.cls} score={h.score} />
            <span className="text-xs text-zinc-500">check-in: {WEEKDAYS[c.checkinWeekday]}</span>
          </div>
          <HealthDims dims={h.dims} />
          <p className="mt-3 text-[11px] text-zinc-500">{HEALTH_DIMS.map((d) => `${d.label}: ${d.hint}`).join(" ")}</p>
        </Card>
        <Card title="O que fazer agora">
          <p className="text-sm text-zinc-200">{h.action}</p>
          <p className="mt-1 text-xs text-zinc-500">{HEALTH_CLASS[h.cls].action}</p>
          {h.churnSignals.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1">{h.churnSignals.map((s) => <span key={s} className="rounded bg-red-500/15 px-1.5 py-0.5 text-[11px] text-red-200">{CHURN_LABEL[s] ?? s}</span>)}</div>
          )}
          <ul className="mt-3 space-y-1 text-xs text-amber-200">{h.flags.slice(0, 6).map((f) => <li key={f.text}>• {f.text}</li>)}</ul>
          <div className="mt-4"><CheckinButton clientId={clientId} clientName={name} initial={checkins[0] && checkins[0].weekOf >= addDays(dayUTC(todayKey()), -6) ? dto(checkins[0]) : null} /></div>
        </Card>
        <Card title="Plano dos primeiros 15 dias">
          {plan.length === 0 ? <Empty>Sem plano. Monte no onboarding abaixo.</Empty> : <div className="space-y-1.5">{plan.map((p) => <PlanCheck key={p.id} clientId={clientId} item={p} />)}</div>}
        </Card>
      </div>
      <Card title="Check-ins">
        {checkins.length === 0 ? <Empty>Nenhum check-in registrado.</Empty> : (
          <div className="space-y-3">
            {checkins.map((k) => (
              <div key={k.id} className="rounded-lg border border-white/10 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="text-zinc-200">Semana de {fmtDate(k.weekOf)}</span>
                  {k.classification && <ClassBadge cls={k.classification as keyof typeof HEALTH_CLASS} />}
                  <span>{k.responded ? "respondeu" : k.sent ? "enviado sem resposta" : "não enviado"}</span>
                  {k.valueScore != null && <span>valor {k.valueScore}</span>}
                  {k.expectationScore != null && <span>expectativa {k.expectationScore}</span>}
                  {k.churnSignals.map((s) => <span key={s} className="text-red-300">⚠ {CHURN_LABEL[s] ?? s}</span>)}
                  <span className="ml-auto"><CheckinButton clientId={clientId} clientName={name} initial={dto(k)} label="editar" className="text-xs text-violet-300 hover:underline" /></span>
                </div>
                <div className="mt-2 grid gap-2 md:grid-cols-3">
                  {CHECKIN_QUESTIONS.map((q) => (k[q.key] ? <div key={q.key}><div className="text-[11px] text-zinc-500">{q.label}</div><div className="whitespace-pre-wrap text-zinc-300">{k[q.key]}</div></div> : null))}
                  {k.action && <div><div className="text-[11px] text-zinc-500">Ação</div><div className="whitespace-pre-wrap text-zinc-300">{k.action}</div></div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card title="Onboarding de CS (call, registro, kickoff e plano de 15 dias)">
        <CsOnboardingForm
          clientId={clientId}
          initial={{
            onboardingCallAt: localDT(c.onboardingCallAt),
            kickoffAt: c.kickoffAt ? c.kickoffAt.toISOString().slice(0, 10) : null,
            checkinWeekday: c.checkinWeekday,
            record: (c.onboardingRecord as Record<string, string> | null) ?? {},
            plan15: plan,
          }}
        />
      </Card>
    </div>
  );
}

async function InstagramBlock({ clientId, instagram, igUserId }: { clientId: string; instagram: string | null; igUserId: string | null }) {
  const [{ clients }, series, posts] = await Promise.all([allResults(30), instagramSeries(clientId, 30), topPosts(30, clientId, 18)]);
  const r = clients.find((c) => c.id === clientId);
  const so = r?.social;
  const label = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
  if (!so && !posts.length)
    return (
      <Card title="Instagram" className="mb-4">
        <p className="text-sm text-zinc-400">
          {instagram ? `Ainda sem dados de ${instagram}. ` : "Informe o @ do cliente. "}
          {igUserId ? "Conta ligada: os números aparecem na próxima atualização." : "O sistema liga a conta sozinho quando a página e o Instagram estão atribuídos ao usuário do sistema da BRJ na Meta."}
        </p>
        <div className="mt-2 flex items-center gap-2 text-sm"><span className="text-zinc-300">{instagram ?? "sem @"}</span><InstagramLink clientId={clientId} instagram={instagram} igUserId={igUserId} /></div>
      </Card>
    );
  return (
    <div className="mb-6 space-y-4">
      <div className="flex items-center gap-2 text-sm text-zinc-300">
        <span className="font-medium text-white">Instagram</span> {instagram} <InstagramLink clientId={clientId} instagram={instagram} igUserId={igUserId} />
        <span className="text-xs text-zinc-500">· últimos 30 dias</span>
      </div>
      {so && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
          <Stat label="Seguidores" value={so.followers != null ? num(so.followers) : "—"} hint={so.followersGain != null ? `${so.followersGain >= 0 ? "+" : ""}${num(so.followersGain)} no período` : undefined} tone={(so.followersGain ?? 0) < 0 ? "bad" : undefined} />
          <Stat label="Alcance" value={num(so.reach)} hint={<Delta cur={so.reach} prev={r?.socialPrev?.reach ?? null} />} />
          <Stat label="Interações" value={num(so.interactions)} hint={<Delta cur={so.interactions} prev={r?.socialPrev?.interactions ?? null} />} />
          <Stat label="Engajamento" value={pct(so.engagementRate, 1)} hint="interações ÷ alcance" />
          <Stat label="Posts" value={so.posts} hint={`${so.reels} reels`} />
          <Stat label="Visitas ao perfil" value={num(so.profileViews)} hint={`${num(so.websiteClicks)} cliques no link`} />
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Seguidores">
          <AreaChart points={series.followers.map((x) => ({ label: label(x.date), value: x.value }))} color="#f472b6" format={(n) => num(n)} />
        </Card>
        <Card title="Alcance por dia">
          <AreaChart points={series.reach.map((x) => ({ label: label(x.date), value: x.value }))} color="#38bdf8" format={(n) => num(n)} />
        </Card>
      </div>
      {posts.length > 0 && (
        <Card title="Posts do período (por alcance)">
          <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
            {posts.map((p) => (
              <a key={p.id} href={p.permalink ?? "#"} target="_blank" className="overflow-hidden rounded-lg border border-white/10 hover:border-white/30">
                <div className="aspect-[4/5] bg-white/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.thumbnailUrl && <img src={p.thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
                </div>
                <div className="p-1.5 text-[11px] text-zinc-400">
                  <div>{fmtDate(p.postedAt)} · {p.type === "REELS" ? "Reels" : p.type === "CAROUSEL" ? "Carrossel" : "Post"}</div>
                  <div className="flex flex-wrap gap-x-1.5">{p.reach != null && <span>👁 {num(p.reach)}</span>}<span>♥ {num(p.likes)}</span><span>💬 {num(p.comments)}</span>{p.saved != null && <span>🔖 {num(p.saved)}</span>}</div>
                </div>
              </a>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
