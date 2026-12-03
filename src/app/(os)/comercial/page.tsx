import { prisma } from "@/lib/prisma";
import { lookups } from "@/lib/os/data";
import { adTotalsByAccount, sumTotals } from "@/lib/os/metrics";
import { contractEnd } from "@/lib/os/insights";
import { addDays, brl, dayUTC, fmtDate, monthKey, monthLabel, num, pct, shiftMonth, startOfMonthUTC, todayKey } from "@/lib/os/format";
import { CHANNELS } from "@/lib/os/constants";
import { Card, Empty, PageHeader, Stat, Table } from "@/components/os/ui";
import { BarChart, Funnel } from "@/components/os/charts";
import LeadBoard, { type LeadDTO } from "@/components/os/LeadBoard";

const MEETING = ["REUNIAO_AGENDADA", "REUNIAO_FEITA", "PROPOSTA", "GANHO"];
const PAID = ["ANUNCIO_FORMULARIO", "ANUNCIO_WHATSAPP"];

export default async function ComercialPage({ searchParams }: { searchParams: { mes?: string } }) {
  const month = searchParams.mes ?? monthKey();
  const from = new Date(month + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const today = dayUTC(todayKey());
  const sixAgo = new Date(shiftMonth(monthKey(), -5) + "-01T00:00:00.000Z");

  const [{ members }, monthLeads, openLeads, agencyAccs, hist, contracts] = await Promise.all([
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
  ]);

  const spendTotals = agencyAccs.length ? sumTotals(Object.values(await adTotalsByAccount(from, addDays(to, -1), agencyAccs.map((a) => a.id)))) : null;
  const spend = spendTotals?.spend ?? 0;
  const meetings = monthLeads.filter((l) => MEETING.includes(l.stage));
  const proposals = monthLeads.filter((l) => ["PROPOSTA", "GANHO"].includes(l.stage));
  const won = monthLeads.filter((l) => l.stage === "GANHO");
  const paidLeads = monthLeads.filter((l) => PAID.includes(l.channel));
  const paidWon = won.filter((l) => PAID.includes(l.channel));
  const newMrr = won.reduce((s, l) => s + Number(l.value ?? 0), 0);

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

      <h2 className="text-sm font-medium text-zinc-200 mb-3">Pipeline</h2>
      <LeadBoard leads={leads} members={members.map((m) => ({ id: m.id, name: m.name }))} />
    </>
  );
}
