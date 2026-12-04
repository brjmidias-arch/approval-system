import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/os/session";
import { clientCards, teamLoad } from "@/lib/os/insights";
import { financeSummary, marginTone } from "@/lib/os/finance";
import { lastSync } from "@/lib/os/data";
import { pixBalances } from "@/lib/os/sync";
import { addDays, brl, dayUTC, hours, num, pct, relDays, startOfMonthUTC, todayKey } from "@/lib/os/format";
import { CHANNELS, TASK_TYPES } from "@/lib/os/constants";
import { Avatar, Badge, Card, Empty, PageHeader, Progress, Stat } from "@/components/os/ui";
import SyncButton from "@/components/os/SyncButton";
import { ClassBadge } from "@/components/os/HealthDims";
import { CheckinButton } from "@/components/os/CsForms";
import { CHURN_LABEL, WEEKDAYS } from "@/lib/os/pant";
import { allResults } from "@/lib/os/results";

export default async function Painel() {
  const user = await requireUser();
  const today = dayUTC(todayKey());
  const monthStart = startOfMonthUTC();
  const isAdmin = user.role === "ADMIN";

  const monday = addDays(today, -((today.getUTCDay() + 6) % 7));
  const [cards, load, urgent, leadsMonth, fin, sync, pix, checkinCfg, weekCheckins] = await Promise.all([
    clientCards(),
    teamLoad(),
    prisma.task.findMany({
      where: {
        status: { notIn: ["CONCLUIDO", "BACKLOG"] },
        dueDate: { lte: today },
        subtasks: { none: {} },
        ...(isAdmin ? {} : { assigneeId: user.teamMemberId ?? "-" }),
      },
      include: { client: { select: { name: true, code: true } }, assignee: { select: { name: true, nickname: true, color: true } } },
      orderBy: [{ dueDate: "asc" }],
      take: 14,
    }),
    prisma.lead.findMany({ where: { createdAt: { gte: monthStart } }, select: { channel: true, stage: true, meetingAt: true, value: true } }),
    isAdmin ? financeSummary() : Promise.resolve(null),
    lastSync(),
    pixBalances(),
    prisma.client.findMany({ where: { status: "ATIVO" }, select: { id: true, checkinWeekday: true } }),
    prisma.clientCheckin.findMany({ where: { weekOf: monday }, select: { clientId: true } }),
  ]);
  const { clients: res } = await allResults(7);
  const soc = res.filter((c) => c.social);
  const igReach = soc.reduce((a, c) => a + c.social!.reach, 0);
  const igGain = soc.reduce((a, c) => a + (c.social!.followersGain ?? 0), 0);
  const igPosts = soc.reduce((a, c) => a + c.social!.posts, 0);
  const resAds = res.filter((c) => c.ads);
  const resSpend = resAds.reduce((a, c) => a + c.ads!.spend, 0);
  const resResults = resAds.reduce((a, c) => a + c.ads!.results, 0);
  const stale = soc.filter((c) => c.social!.lastPost && Date.now() - c.social!.lastPost.getTime() > 5 * 86400000);

  const active = cards.filter((c) => c.status === "ATIVO");
  const onboarding = cards.filter((c) => c.status === "ONBOARDING");
  const RANK = { VERMELHO: 0, AMARELO: 1, VERDE: 2 } as const;
  const attention = cards.filter((c) => c.health.cls !== "VERDE").sort((a, b) => RANK[a.health.cls] - RANK[b.health.cls] || a.health.score - b.health.score);
  const red = cards.filter((c) => c.health.cls === "VERMELHO");
  const yellow = cards.filter((c) => c.health.cls === "AMARELO");
  const green = cards.filter((c) => c.health.cls === "VERDE");
  const doneCheckin = new Set(weekCheckins.map((k) => k.clientId));
  const wd = today.getUTCDay();
  const checkinsToday = checkinCfg
    .filter((c) => !doneCheckin.has(c.id) && (c.checkinWeekday === wd || (wd >= 1 && wd <= 5 && c.checkinWeekday < wd)))
    .map((c) => ({ ...c, card: cards.find((x) => x.id === c.id) }))
    .filter((c) => c.card)
    .sort((a, b) => a.checkinWeekday - b.checkinWeekday);
  const overdueAll = load.reduce((s, m) => s + m.overdue, 0);
  const meetings = leadsMonth.filter((l) => ["REUNIAO_AGENDADA", "CONFIRMADO", "REUNIAO_FEITA", "PROPOSTA", "GANHO"].includes(l.stage)).length;
  const won = leadsMonth.filter((l) => l.stage === "GANHO");
  const byChannel = Object.entries(
    leadsMonth.reduce<Record<string, number>>((acc, l) => ((acc[l.channel] = (acc[l.channel] ?? 0) + 1), acc), {})
  ).sort((a, b) => b[1] - a[1]);
  const lowPix = pix.filter((p) => p.daysLeft != null && p.daysLeft < 3);

  return (
    <>
      <PageHeader
        title={`Olá, ${user.name.split(" ")[0]}`}
        subtitle={new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" })}
        actions={<SyncButton last={sync} />}
      />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-6">
        <Stat label="Clientes ativos" value={active.length} hint={`${onboarding.length} em onboarding`} />
        {isAdmin && fin ? (
          <Stat label="Receita recorrente (MRR)" value={brl(fin.mrr, { compact: true })} hint={`ticket médio ${brl(fin.ticket)}`} />
        ) : (
          <Stat label="Tarefas abertas" value={load.reduce((s, m) => s + m.open, 0)} />
        )}
        <Stat label="Tarefas atrasadas" value={overdueAll} tone={overdueAll > 0 ? "bad" : "good"} hint="em toda a equipe" />
        <Stat label="Saúde da carteira" value={`${green.length} · ${yellow.length} · ${red.length}`} hint="verdes · amarelos · vermelhos" tone={red.length ? "bad" : yellow.length ? "warn" : "good"} />
        <Stat label="Leads no mês" value={leadsMonth.length} hint={`${meetings} reuniões · ${won.length} ganhos`} />
        <Stat label="Anúncios (clientes, 7d)" value={brl(resSpend, { compact: true })} hint={`${num(resResults)} resultados`} />
      </div>

      {lowPix.length > 0 && (
        <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Saldo PIX acabando:{" "}
          {lowPix.map((p) => (p.remaining <= 0 ? `${p.name} (saldo esgotado, recarregar)` : `${p.name} (${brl(p.remaining)}, ~${p.daysLeft!.toFixed(1)} dias)`)).join(" · ")}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Sucesso do cliente: quem pede atenção" href="/cs" className="xl:col-span-2">
          {red.length > 0 && (
            <div className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {red.length} cliente(s) vermelho(s): intervenção em 24 a 48h ({red.map((c) => c.name).join(", ")})
            </div>
          )}
          {attention.length === 0 ? (
            <Empty>Todos os clientes estão verdes.</Empty>
          ) : (
            <ul className="divide-y divide-white/5">
              {attention.slice(0, 8).map((c) => (
                <li key={c.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <Link href={`/clientes/${c.id}?tab=cs`} className="font-medium text-white hover:underline">
                      {c.name}
                    </Link>
                    {c.health.churnSignals.length > 0 && (
                      <span className="ml-2 text-[11px] text-red-300">⚠ {c.health.churnSignals.map((x) => CHURN_LABEL[x] ?? x).join(", ")}</span>
                    )}
                    <div className="text-xs text-zinc-400 mt-0.5">{c.health.flags.filter((f) => !f.text.startsWith("Sinal de churn")).map((f) => f.text).join(" · ")}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">→ {c.health.action}</div>
                  </div>
                  <ClassBadge cls={c.health.cls} score={c.health.score} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Check-ins para fazer (${checkinsToday.length})`} href="/cs?tab=checkins">
          {checkinsToday.length === 0 ? (
            <Empty>Check-ins da semana em dia.</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {checkinsToday.slice(0, 8).map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">
                    <Link href={`/clientes/${c.id}?tab=cs`} className="text-zinc-200 hover:underline">{c.card!.name}</Link>
                    <span className={`ml-1.5 text-[11px] ${c.checkinWeekday < wd ? "text-red-300" : "text-zinc-500"}`}>{c.checkinWeekday < wd ? `atrasado (${WEEKDAYS[c.checkinWeekday]})` : "hoje"}</span>
                  </span>
                  <CheckinButton clientId={c.id} clientName={c.card!.name} label="Registrar" className="text-xs text-violet-300 hover:underline" />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Carga da equipe (próximos 7 dias)" href="/equipe">
          <ul className="space-y-3">
            {load.map((m) => (
              <li key={m.id}>
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <Avatar name={m.name} color={m.color} size={20} /> {m.name}
                  </span>
                  <span className="text-xs text-zinc-400 tabular-nums">
                    {hours(m.plannedMin)} / {hours(m.capacityMin)}
                    {m.overdue > 0 && <span className="text-red-300"> · {m.overdue} atras.</span>}
                  </span>
                </div>
                <div className="mt-1">
                  <Progress value={m.load} />
                </div>
              </li>
            ))}
            {load.length === 0 && <Empty>Cadastre a equipe em Configurações.</Empty>}
          </ul>
        </Card>

        <Card title={isAdmin ? "Atrasadas e para hoje (toda a equipe)" : "Minhas tarefas de hoje"} href="/esteira" className="xl:col-span-2">
          {urgent.length === 0 ? (
            <Empty>Nada atrasado. 👌</Empty>
          ) : (
            <ul className="divide-y divide-white/5">
              {urgent.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2">
                  <span className="w-5 text-center">{TASK_TYPES[t.type]?.icon}</span>
                  <Link href={`/esteira?task=${t.id}`} className="flex-1 min-w-0 truncate text-sm text-zinc-200 hover:text-white">
                    {t.client && <span className="text-zinc-500">{t.client.code ?? t.client.name} · </span>}
                    {t.title}
                  </Link>
                  {t.priority === "URGENTE" && <Badge tone="red">urgente</Badge>}
                  <span className={`text-xs whitespace-nowrap ${t.dueDate && t.dueDate < today ? "text-red-300" : "text-amber-300"}`}>{relDays(t.dueDate)}</span>
                  {t.assignee && <Avatar name={t.assignee.nickname || t.assignee.name} color={t.assignee.color} size={20} />}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Resultados dos clientes (7 dias)" href="/resultados">
          <ul className="space-y-2 text-sm">
            <li className="flex justify-between"><span className="text-zinc-400">Alcance no Instagram</span><span className="tabular-nums">{num(igReach)}</span></li>
            <li className="flex justify-between"><span className="text-zinc-400">Seguidores ganhos</span><span className="tabular-nums">{num(igGain)}</span></li>
            <li className="flex justify-between"><span className="text-zinc-400">Posts publicados</span><span className="tabular-nums">{igPosts}</span></li>
            <li className="flex justify-between"><span className="text-zinc-400">Investido em anúncios</span><span className="tabular-nums">{brl(resSpend)}</span></li>
            <li className="flex justify-between"><span className="text-zinc-400">Resultados (leads + conversas)</span><span className="tabular-nums">{num(resResults)}{resResults ? <span className="text-zinc-500"> · {brl(resSpend / resResults)}</span> : null}</span></li>
          </ul>
          {soc.length === 0 && <p className="mt-2 text-xs text-zinc-500">Instagram dos clientes ainda sem dados: veja Resultados → Conexões.</p>}
          {stale.length > 0 && <p className="mt-2 text-xs text-amber-300">Sem post há mais de 5 dias: {stale.map((c) => c.name).join(", ")}</p>}
        </Card>

        <Card title="Comercial do mês" href="/comercial">
          {byChannel.length === 0 ? (
            <Empty>Nenhum lead cadastrado este mês.</Empty>
          ) : (
            <ul className="space-y-2 text-sm">
              {byChannel.map(([ch, n]) => (
                <li key={ch} className="flex justify-between">
                  <span className="text-zinc-300">{CHANNELS[ch] ?? ch}</span>
                  <span className="tabular-nums text-white">{n}</span>
                </li>
              ))}
              <li className="flex justify-between border-t border-white/10 pt-2 text-zinc-400">
                <span>Taxa lead → reunião</span>
                <span>{pct(leadsMonth.length ? meetings / leadsMonth.length : null)}</span>
              </li>
              <li className="flex justify-between text-zinc-400">
                <span>Vendas fechadas</span>
                <span>{won.length} · {brl(won.reduce((s, l) => s + Number(l.value ?? 0), 0))}/mês</span>
              </li>
            </ul>
          )}
        </Card>

        {isAdmin && fin && (
          <Card title="Financeiro do mês" href="/financeiro" className="xl:col-span-3">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
              <div>
                <div className="text-xs text-zinc-500">Entradas</div>
                <div className="text-lg text-emerald-300 tabular-nums">{brl(fin.current.entradas)}</div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">Saídas</div>
                <div className="text-lg text-red-300 tabular-nums">{brl(fin.current.saidas)}</div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">Margem</div>
                <div className="text-lg tabular-nums">
                  {pct(fin.current.margem)} <Badge tone={marginTone(fin.current.margem).tone}>{marginTone(fin.current.margem).text}</Badge>
                </div>
              </div>
              <div>
                <div className="text-xs text-zinc-500">A receber no mês</div>
                <div className="text-lg tabular-nums">{brl(fin.toReceive)}</div>
                {fin.lateTotal > 0 && <div className="text-xs text-red-300">{brl(fin.lateTotal)} em atraso</div>}
              </div>
              <div>
                <div className="text-xs text-zinc-500">Reserva (meta 3 meses de custo)</div>
                <div className="text-lg tabular-nums">{brl(fin.reserve)}</div>
                <Progress value={fin.reserveGoal ? fin.reserve / fin.reserveGoal : 0} tone="bg-violet-400" />
              </div>
            </div>
          </Card>
        )}
      </div>

      <p className="mt-6 text-xs text-zinc-600">
        Próxima semana: {addDays(today, 7).toLocaleDateString("pt-BR", { timeZone: "UTC" })} · Regra BRJ: conteúdo da semana seguinte pronto e agendado até quinta.
      </p>
    </>
  );
}
