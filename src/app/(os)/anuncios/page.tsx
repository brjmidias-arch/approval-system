import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { adTotalsByAccount, cqcByEvent, dailySeries, sumTotals } from "@/lib/os/metrics";
import { pixBalances } from "@/lib/os/sync";
import { lastSync } from "@/lib/os/data";
import { addDays, brl, dayUTC, num, pct, todayKey } from "@/lib/os/format";
import { Badge, Card, Delta, Empty, PageHeader, Stat, Table } from "@/components/os/ui";
import { AreaChart } from "@/components/os/charts";
import AdAccountsManager from "@/components/os/AdAccountsManager";
import SyncButton from "@/components/os/SyncButton";

export default async function AnunciosPage() {
  const today = dayUTC(todayKey());
  const [accounts, clients, pix, sync] = await Promise.all([
    prisma.adAccount.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { client: { select: { id: true, name: true } } } }),
    prisma.client.findMany({ where: { status: { not: "ENCERRADO" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    pixBalances(),
    lastSync(),
  ]);
  const active = accounts.filter((a) => a.active);
  const ids = active.map((a) => a.id);
  const clientIds = active.filter((a) => !a.isAgency).map((a) => a.id);
  const [cur, prev, spendS, ...cqc] = await Promise.all([
    adTotalsByAccount(addDays(today, -7), addDays(today, -1), ids),
    adTotalsByAccount(addDays(today, -14), addDays(today, -8), ids),
    dailySeries({ source: "META_ADS", metric: "spend", days: 30, accountIds: clientIds }),
    ...active.filter((a) => a.datasetId).map((a) => cqcByEvent(a.datasetId!, addDays(today, -7), today)),
  ]);
  const clientTot = sumTotals(clientIds.map((i) => cur[i]).filter(Boolean));
  const clientPrev = sumTotals(clientIds.map((i) => prev[i]).filter(Boolean));
  const withDataset = active.filter((a) => a.datasetId);

  return (
    <>
      <PageHeader
        title="Anúncios e CQC"
        subtitle="Todas as contas de Meta Ads e os conjuntos de dados do CQC. Somente leitura: o sistema nunca altera campanhas."
        actions={<SyncButton last={sync} />}
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5 mb-6">
        <Stat label="Investido pelos clientes (7d)" value={brl(clientTot.spend)} hint={<Delta cur={clientTot.spend} prev={clientPrev.spend} />} />
        <Stat label="Leads" value={num(clientTot.leads)} hint={<Delta cur={clientTot.leads} prev={clientPrev.leads} />} />
        <Stat label="Conversas" value={num(clientTot.conversas)} hint={<Delta cur={clientTot.conversas} prev={clientPrev.conversas} />} />
        <Stat label="Custo por resultado médio" value={clientTot.cpr ? brl(clientTot.cpr) : "—"} hint={<Delta cur={clientTot.cpr} prev={clientPrev.cpr} inverse />} />
        <Stat label="Contas ativas" value={active.length} hint={`${withDataset.length} com CQC`} />
      </div>

      {pix.length > 0 && (
        <Card title="Saldo das contas PIX (pré-pagas)" className="mb-4">
          <div className="grid gap-3 md:grid-cols-3">
            {pix.map((p) => (
              <div key={p.id} className={`rounded-lg border p-3 ${p.daysLeft != null && p.daysLeft < 3 ? "border-red-500/40 bg-red-500/10" : "border-white/10"}`}>
                <div className="text-sm text-zinc-200">{p.name}</div>
                <div className="text-xl font-semibold tabular-nums text-white">{brl(p.remaining)}</div>
                <div className="text-xs text-zinc-400">ritmo {brl(p.pace)}/dia · {p.daysLeft != null ? `~${p.daysLeft.toFixed(1)} dias` : "sem gasto recente"}</div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-500">O Meta não informa saldo pré-pago: o sistema desconta o gasto do saldo que você informou na ficha do cliente. Atualize lá a cada recarga.</p>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3 mb-4">
        <Card title="Desempenho por conta (últimos 7 dias fechados)" className="xl:col-span-2">
          {active.length === 0 ? <Empty>Nenhuma conta cadastrada.</Empty> : (
            <Table head={["Conta", "Cliente", "Status", "Investido", "Leads", "Conversas", "Custo/result.", "vs sem. ant.", "CTR"]}>
              {active.map((a) => {
                const t = cur[a.id];
                const p = prev[a.id];
                return (
                  <tr key={a.id}>
                    <td className="py-2 pr-3 text-zinc-200">{a.name}{a.isAgency && <Badge tone="violet" className="ml-2">BRJ</Badge>}</td>
                    <td className="pr-3 text-zinc-400">{a.client ? <Link className="hover:text-white" href={`/clientes/${a.client.id}?tab=resultados`}>{a.client.name}</Link> : "—"}</td>
                    <td className="pr-3 text-xs">{a.status ? <Badge tone={a.status === "ATIVA" ? "emerald" : "red"}>{a.status.toLowerCase()}</Badge> : "—"}</td>
                    <td className="pr-3 tabular-nums">{t ? brl(t.spend) : "—"}</td>
                    <td className="pr-3 tabular-nums">{t ? num(t.leads) : "—"}</td>
                    <td className="pr-3 tabular-nums">{t ? num(t.conversas) : "—"}</td>
                    <td className="pr-3 tabular-nums">{t?.cpr ? brl(t.cpr) : "—"}</td>
                    <td className="pr-3 text-xs"><Delta cur={t?.cpr ?? null} prev={p?.cpr ?? null} inverse /></td>
                    <td className="tabular-nums text-zinc-400">{pct(t?.ctr ?? null, 2)}</td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
        <Card title="Investimento dos clientes por dia (30d)">
          <AreaChart points={spendS.map((x) => ({ label: `${x.date.slice(8, 10)}/${x.date.slice(5, 7)}`, value: x.value }))} format={(n) => brl(n)} />
        </Card>
      </div>

      <Card title="CQC · eventos recebidos nos conjuntos de dados (7 dias)" className="mb-4">
        {withDataset.length === 0 ? (
          <Empty>Informe o ID do conjunto de dados de cada cliente com CQC na tabela abaixo.</Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {withDataset.map((a, i) => {
              const ev = cqc[i] as Record<string, number>;
              const list = Object.entries(ev).sort((x, y) => y[1] - x[1]);
              return (
                <div key={a.id} className="rounded-lg border border-white/10 p-3">
                  <div className="text-sm text-zinc-200">{a.client?.name ?? a.name}</div>
                  <div className="text-[11px] text-zinc-500 mb-2">conjunto {a.datasetId}</div>
                  {list.length === 0 ? (
                    <div className="text-xs text-red-300">Nenhum evento em 7 dias: verificar instalação.</div>
                  ) : (
                    <ul className="text-xs space-y-0.5">
                      {list.slice(0, 8).map(([k, v]) => (
                        <li key={k} className="flex justify-between"><span className="text-zinc-400">{k}</span><span className="tabular-nums text-zinc-200">{num(v)}</span></li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title="Contas e vínculos">
        <AdAccountsManager
          accounts={accounts.map((a) => ({ id: a.id, name: a.name, clientId: a.clientId, isAgency: a.isAgency, active: a.active, datasetId: a.datasetId }))}
          clients={clients}
        />
      </Card>
    </>
  );
}
