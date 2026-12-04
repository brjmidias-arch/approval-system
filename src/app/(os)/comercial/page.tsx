import { prisma } from "@/lib/prisma";
import { lookups } from "@/lib/os/data";
import { adTotalsByAccount, sumTotals } from "@/lib/os/metrics";
import { contractEnd } from "@/lib/os/insights";
import { addDays, brl, dayUTC, fmtDate, monthKey, monthLabel, num, pct, shiftMonth, startOfMonthUTC, todayKey } from "@/lib/os/format";
import { CHANNELS } from "@/lib/os/constants";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/os/ui";
import { BarChart, Funnel } from "@/components/os/charts";
import LeadBoard, { type LeadDTO } from "@/components/os/LeadBoard";
import { BENCHMARKS, KPI_CHANNELS, LOSS_TYPES, SALES_RITUALS } from "@/lib/os/pant";
import { getChecklists, isoWeek } from "@/lib/os/pantData";
import { DeleteKpi, KpiForm } from "@/components/os/PantForms";
import { Checklist } from "@/components/os/CsForms";

const MEETING = ["REUNIAO_AGENDADA", "CONFIRMADO", "REUNIAO_FEITA", "PROPOSTA", "GANHO"];
const PAID = ["ANUNCIO_FORMULARIO", "ANUNCIO_WHATSAPP"];

export default async function ComercialPage({ searchParams }: { searchParams: { mes?: string } }) {
  const month = searchParams.mes ?? monthKey();
  const from = new Date(month + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const today = dayUTC(todayKey());
  const sixAgo = new Date(shiftMonth(monthKey(), -5) + "-01T00:00:00.000Z");

  const ritualKey = `rituais_comerciais:${isoWeek(todayKey())}`;
  const [{ members }, monthLeads, openLeads, agencyAccs, hist, contracts, kpis, rituals] = await Promise.all([
    lookups(),
    prisma.lead.findMany({ where: { createdAt: { gte: from, lt: to } } }),
    prisma.lead.findMany({
      where: { OR: [{ stage: { notIn: ["GANHO", "PERDIDO"] } }, { updatedAt: { gte: addDays(today, -30) } }] },
      include: { activities: { orderBy: { createdAt: "desc" }, take: 30 } },
      orderBy: { updatedAt: "desc" },
      take: 400,
    }),
    prisma.adAccount.findMany({ where: { isAgency: true } }),
    prisma.lead.findMany({ where: { createdAt: { gte: sixAgo } }, select: { createdAt: true, stage: true, wonAt: true } }),
    prisma.contract.findMany({ where: { status: "ATIVO" }, include: { client: { select: { name: true, id: true } } } }),
    prisma.dailyKpi.findMany({ where: { date: { gte: from, lt: to } }, orderBy: [{ date: "desc" }, { channel: "asc" }] }),
    getChecklists([ritualKey]),
  ]);

  const spendTotals = agencyAccs.length ? sumTotals(Object.values(await adTotalsByAccount(from, addDays(to, -1), agencyAccs.map((a) => a.id)))) : null;
  const spend = spendTotals?.spend ?? 0;
  const meetings = monthLeads.filter((l) => MEETING.includes(l.stage));
  const proposals = monthLeads.filter((l) => ["PROPOSTA", "GANHO"].includes(l.stage));
  const won = monthLeads.filter((l) => l.stage === "GANHO");
  const paidLeads = monthLeads.filter((l) => PAID.includes(l.channel));
  const paidWon = won.filter((l) => PAID.includes(l.channel));
  const newMrr = won.reduce((s, l) => s + Number(l.value ?? 0), 0);
  const k = (f: "spend" | "leads" | "mqls" | "approaches" | "replies" | "connected" | "scheduled" | "held" | "sales") => kpis.reduce((a, r) => a + (r[f] ?? 0), 0);
  const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
  const leadMql = monthLeads.filter((l) => l.mql != null);
  const leadShow = monthLeads.filter((l) => l.showUp != null);
  const kpiSpend = k("spend") || spend;
  const actual: Record<string, number | null> = {
    ctr: spendTotals?.ctr ?? null,
    cpl: ratio(kpiSpend, k("leads") || paidLeads.length),
    mql: k("leads") ? ratio(k("mqls"), k("leads")) : ratio(leadMql.filter((l) => l.mql).length, leadMql.length),
    conexao: ratio(k("connected"), k("leads") || k("approaches")),
    dm: ratio(k("replies"), k("approaches")),
    showup: k("scheduled") ? ratio(k("held"), k("scheduled")) : ratio(leadShow.filter((l) => l.showUp).length, leadShow.length),
    fechamento: k("held") ? ratio(k("sales"), k("held")) : ratio(won.length, monthLeads.filter((l) => l.showUp || ["REUNIAO_FEITA", "PROPOSTA", "GANHO"].includes(l.stage)).length),
  };
  const lost = monthLeads.filter((l) => l.stage === "PERDIDO");

  const channels = Object.keys(CHANNELS)
    .map((ch) => {
      const ls = monthLeads.filter((l) => l.channel === ch);
      const w = ls.filter((l) => l.stage === "GANHO");
      return { ch, leads: ls.length, meetings: ls.filter((l) => MEETING.includes(l.stage)).length, won: w.length, mrr: w.reduce((s, l) => s + Number(l.value ?? 0), 0) };
    })
    .filter((c) => c.leads > 0);

  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey(), i - 5));
  const renew = contracts
    .map((c) => ({ ...c, end: contractEnd(c) }))
    .filter((c) => (c.end.getTime() - today.getTime()) / 86400000 <= 75)
    .sort((a, b) => a.end.getTime() - b.end.getTime());

  const leads: LeadDTO[] = openLeads.map((l) => ({
    id: l.id, name: l.name, company: l.company, phone: l.phone, instagram: l.instagram, segment: l.segment, city: l.city,
    channel: l.channel, campaign: l.campaign, offer: l.offer, stage: l.stage, value: l.value != null ? Number(l.value) : null,
    ownerId: l.ownerId, nextActionAt: l.nextActionAt?.toISOString() ?? null, meetingAt: l.meetingAt?.toISOString() ?? null,
    notes: l.notes, lostReason: l.lostReason, clientId: l.clientId, createdAt: l.createdAt.toISOString(),
    mql: l.mql, revenueRange: l.revenueRange, decisionMaker: l.decisionMaker, painPoint: l.painPoint, goal: l.goal, urgency: l.urgency,
    icpFit: l.icpFit, awareness: l.awareness, lossType: l.lossType, spin: (l.spin as Record<string, string> | null) ?? null,
    confirmations: (l.confirmations as Record<string, boolean> | null) ?? null, showUp: l.showUp, contractMonths: l.contractMonths,
    activities: l.activities.map((a) => ({ id: a.id, type: a.type, body: a.body, createdBy: a.createdBy, createdAt: a.createdAt.toISOString() })),
  }));

  return (
    <>
      <PageHeader
        title="Comercial"
        subtitle={`Canais de aquisição, funil e custo de aquisição · ${monthLabel(month)}`}
        actions={
          <div className="flex gap-1">
            {months.map((m) => (
              <a key={m} href={`/comercial?mes=${m}`} className={`rounded-md px-2 py-1 text-xs ${m === month ? "bg-white/10 text-white" : "text-zinc-500 hover:text-white"}`}>{monthLabel(m)}</a>
            ))}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6 mb-6">
        <Stat label="Leads" value={monthLeads.length} hint={`${paidLeads.length} de anúncio`} />
        <Stat label="Reuniões" value={meetings.length} hint={`lead → reunião ${pct(monthLeads.length ? meetings.length / monthLeads.length : null)}`} />
        <Stat label="Vendas" value={won.length} hint={`reunião → venda ${pct(meetings.length ? won.length / meetings.length : null)}`} tone={won.length ? "good" : undefined} />
        <Stat label="Nova receita recorrente" value={brl(newMrr)} hint="soma das mensalidades vendidas" />
        <Stat label="Investimento em anúncios da BRJ" value={brl(spend)} hint={agencyAccs.length ? `CPL ${paidLeads.length ? brl(spend / paidLeads.length) : "—"}` : "marque a conta da BRJ em Anúncios"} />
        <Stat label="CAC (anúncios)" value={paidWon.length ? brl(spend / paidWon.length) : "—"} hint={newMrr && spend ? `retorno em ${num(spend / newMrr, 1)} mês` : undefined} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3 mb-6">
        <Card title="Funil do mês">
          <Funnel
            steps={[
              { label: "Leads", value: monthLeads.length, color: "#38bdf8" },
              { label: "Qualificados", value: monthLeads.filter((l) => !["NOVO", "CONTATO", "PERDIDO"].includes(l.stage) || (l.stage === "PERDIDO" && l.lostReason)).length, color: "#818cf8" },
              { label: "Reuniões", value: meetings.length, color: "#a78bfa" },
              { label: "Propostas", value: proposals.length, color: "#f0abfc" },
              { label: "Vendas", value: won.length, color: "#34d399" },
            ]}
          />
        </Card>
        <Card title="Por canal de aquisição" className="xl:col-span-2">
          {channels.length === 0 ? <Empty>Sem leads neste mês.</Empty> : (
            <Table head={["Canal", "Leads", "Reuniões", "Vendas", "Conversão", "Receita nova", "Custo / CAC"]}>
              {channels.map((c) => (
                <tr key={c.ch}>
                  <td className="py-2 text-zinc-200">{CHANNELS[c.ch]}</td>
                  <td className="tabular-nums">{c.leads}</td>
                  <td className="tabular-nums">{c.meetings}</td>
                  <td className="tabular-nums">{c.won}</td>
                  <td className="tabular-nums text-zinc-400">{pct(c.leads ? c.won / c.leads : null, 1)}</td>
                  <td className="tabular-nums">{brl(c.mrr)}</td>
                  <td className="tabular-nums text-zinc-400">
                    {PAID.includes(c.ch) && paidLeads.length ? `${brl((spend * c.leads) / paidLeads.length)}${c.won ? ` · ${brl((spend * c.leads) / paidLeads.length / c.won)}` : ""}` : "—"}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Leads e vendas (6 meses)" className="xl:col-span-2">
          <BarChart
            labels={months.map(monthLabel)}
            series={[
              { name: "Leads", color: "#38bdf8", values: months.map((m) => hist.filter((h) => h.createdAt.toISOString().slice(0, 7) === m).length) },
              { name: "Vendas", color: "#34d399", values: months.map((m) => hist.filter((h) => h.stage === "GANHO" && (h.wonAt ?? h.createdAt).toISOString().slice(0, 7) === m).length) },
            ]}
          />
        </Card>
        <Card title="Renovações (próximos 75 dias)">
          {renew.length === 0 ? <Empty>Nenhum contrato vencendo.</Empty> : (
            <ul className="space-y-2 text-sm">
              {renew.map((r) => (
                <li key={r.id} className="flex justify-between">
                  <a href={`/clientes/${r.client.id}?tab=financeiro`} className="text-zinc-200 hover:underline">{r.client.name}</a>
                  <span className={`text-xs ${r.end < today ? "text-red-300" : "text-amber-300"}`}>{fmtDate(r.end, true)} · {brl(Number(r.monthlyValue))}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mb-6 grid gap-4 xl:grid-cols-3">
        <Card title="Indicadores do mês × referências Pant">
          <ul className="space-y-2 text-sm">
            {BENCHMARKS.map((b) => {
              const v = actual[b.key];
              const good = v == null ? null : b.dir === "up" ? v >= (b.min ?? 0) : v <= (b.max ?? Infinity);
              return (
                <li key={b.key} className="flex items-center justify-between gap-2">
                  <span className="text-zinc-300">{b.label}<span className="block text-[11px] text-zinc-500">ref. {b.ref}</span></span>
                  <span className={`tabular-nums ${good == null ? "text-zinc-500" : good ? "text-emerald-300" : "text-red-300"}`}>
                    {v == null ? "—" : b.unit === "brl" ? brl(v) : pct(v, 1)}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-[11px] text-zinc-500">Vem dos KPIs diários lançados; sem lançamento, usa os campos dos leads (MQL, compareceu).</p>
        </Card>
        <Card title="KPIs diários" className="xl:col-span-2">
          <KpiForm />
          {kpis.length === 0 ? <div className="mt-3"><Empty>Nenhum KPI lançado em {monthLabel(month)}.</Empty></div> : (
            <div className="mt-4 overflow-x-auto">
              <Table head={["Dia", "Canal", "Verba", "Leads", "MQL", "Taxa MQL", "CPMQL", "Agend.", "Realiz.", "Show-up", "Vendas", ""]}>
                {kpis.map((r) => (
                  <tr key={r.id} title={r.notes ?? ""}>
                    <td className="py-1.5 text-zinc-300">{fmtDate(r.date)}</td>
                    <td className="text-zinc-400">{KPI_CHANNELS[r.channel] ?? r.channel}</td>
                    <td className="tabular-nums">{r.spend != null ? brl(r.spend) : "—"}</td>
                    <td className="tabular-nums">{r.leads ?? "—"}</td>
                    <td className="tabular-nums">{r.mqls ?? "—"}</td>
                    <td className="tabular-nums text-zinc-400">{pct(ratio(r.mqls ?? 0, r.leads ?? 0), 0)}</td>
                    <td className="tabular-nums text-zinc-400">{r.spend && r.mqls ? brl(r.spend / r.mqls) : "—"}</td>
                    <td className="tabular-nums">{r.scheduled ?? "—"}</td>
                    <td className="tabular-nums">{r.held ?? "—"}</td>
                    <td className="tabular-nums text-zinc-400">{pct(ratio(r.held ?? 0, r.scheduled ?? 0), 0)}</td>
                    <td className="tabular-nums">{r.sales ?? "—"}</td>
                    <td><DeleteKpi id={r.id} /></td>
                  </tr>
                ))}
                <tr className="font-medium">
                  <td className="py-1.5 text-zinc-200">Mês</td><td />
                  <td className="tabular-nums">{brl(k("spend"))}</td>
                  <td className="tabular-nums">{k("leads")}</td>
                  <td className="tabular-nums">{k("mqls")}</td>
                  <td className="tabular-nums">{pct(ratio(k("mqls"), k("leads")), 0)}</td>
                  <td className="tabular-nums">{k("mqls") ? brl(k("spend") / k("mqls")) : "—"}</td>
                  <td className="tabular-nums">{k("scheduled")}</td>
                  <td className="tabular-nums">{k("held")}</td>
                  <td className="tabular-nums">{pct(ratio(k("held"), k("scheduled")), 0)}</td>
                  <td className="tabular-nums">{k("sales")}</td><td />
                </tr>
              </Table>
            </div>
          )}
        </Card>
        <Card title="Rituais comerciais da semana">
          <Checklist storeKey={ritualKey} items={SALES_RITUALS.map((r) => r.label)} done={rituals[ritualKey]} />
        </Card>
        <Card title={`Perdas do mês (${lost.length})`}>
          {lost.length === 0 ? <Empty>Nenhuma perda.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {Object.entries(LOSS_TYPES).map(([key, label]) => {
                const n = lost.filter((l) => (l.lossType ?? "OUTRO") === key).length;
                return n ? <li key={key} className="flex justify-between"><span className="text-zinc-300">{label}</span><span className="text-zinc-400">{n} · {pct(n / lost.length, 0)}</span></li> : null;
              })}
            </ul>
          )}
        </Card>
        <Card title="Pré-call e confirmações">
          {(() => {
            const sched = openLeads.filter((l) => ["REUNIAO_AGENDADA", "CONFIRMADO"].includes(l.stage));
            if (!sched.length) return <Empty>Nenhuma reunião agendada.</Empty>;
            return (
              <ul className="space-y-1.5 text-sm">
                {sched.map((l) => {
                  const c = (l.confirmations as Record<string, boolean> | null) ?? {};
                  const n = Object.values(c).filter(Boolean).length;
                  return (
                    <li key={l.id} className="flex justify-between gap-2">
                      <span className="truncate text-zinc-200">{l.company || l.name}</span>
                      <span className="whitespace-nowrap text-xs text-zinc-400">{l.meetingAt ? fmtDate(l.meetingAt) : "sem horário"} · conf. {n}/4</span>
                    </li>
                  );
                })}
              </ul>
            );
          })()}
        </Card>
      </div>

      <h2 className="text-sm font-medium text-zinc-200 mb-3">Pipeline (CRM Pant)</h2>
      <LeadBoard leads={leads} members={members.map((m) => ({ id: m.id, name: m.name }))} />
    </>
  );
}
