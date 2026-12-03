import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/os/session";
import { lookups } from "@/lib/os/data";
import { financeSummary, marginTone } from "@/lib/os/finance";
import { contractEnd } from "@/lib/os/insights";
import { brl, fmtDate, monthKey, monthLabel, pct, shiftMonth } from "@/lib/os/format";
import { SERVICES } from "@/lib/os/constants";
import { Badge, Card, Empty, PageHeader, Progress, Stat, Table, Tabs } from "@/components/os/ui";
import { BarChart } from "@/components/os/charts";
import { AccountForm, DeleteTxButton, NewInvoiceForm, PayInvoice, TransactionForm } from "@/components/os/FinanceForms";

export default async function FinanceiroPage({ searchParams }: { searchParams: { tab?: string; mes?: string } }) {
  await requireUser("ADMIN");
  const tab = searchParams.tab ?? "visao";
  const month = searchParams.mes ?? monthKey();
  return (
    <>
      <PageHeader title="Financeiro" subtitle="Receita recorrente, cobranças, lançamentos e saúde financeira da BRJ." />
      <Tabs
        items={[
          { key: "visao", label: "Visão geral" },
          { key: "cobrancas", label: "Cobranças" },
          { key: "lancamentos", label: "Lançamentos" },
          { key: "contratos", label: "Contratos" },
        ]}
        active={tab}
        base={`/financeiro?mes=${month}`}
      />
      {tab === "visao" && <Visao />}
      {tab === "cobrancas" && <Cobrancas month={month} />}
      {tab === "lancamentos" && <Lancamentos month={month} />}
      {tab === "contratos" && <Contratos />}
    </>
  );
}

function MonthNav({ month, tab }: { month: string; tab: string }) {
  return (
    <div className="flex items-center gap-2 mb-4 text-sm">
      <Link className="os-btn-ghost py-1" href={`/financeiro?tab=${tab}&mes=${shiftMonth(month, -1)}`}>←</Link>
      <span className="text-white w-20 text-center">{monthLabel(month)}</span>
      <Link className="os-btn-ghost py-1" href={`/financeiro?tab=${tab}&mes=${shiftMonth(month, 1)}`}>→</Link>
    </div>
  );
}

async function Visao() {
  const f = await financeSummary();
  const m = marginTone(f.current.margem);
  const team = await prisma.teamMember.aggregate({ where: { active: true }, _sum: { monthlyCost: true } });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Receita recorrente (MRR)" value={brl(f.mrr)} hint={`${f.activeContracts} contratos · ticket ${brl(f.ticket)}`} />
        <Stat label="Entradas do mês" value={brl(f.current.entradas)} tone="good" hint={`${brl(f.received)} de mensalidades`} />
        <Stat label="Saídas do mês" value={brl(f.current.saidas)} tone="bad" hint={team._sum.monthlyCost ? `equipe prevista ${brl(Number(team._sum.monthlyCost))}` : undefined} />
        <Stat label="Margem líquida" value={pct(f.current.margem)} tone={m.tone === "emerald" ? "good" : m.tone === "red" ? "bad" : "warn"} hint={`${m.text} · meta 35% mín., 50% ideal`} />
        <Stat label="A receber no mês" value={brl(f.toReceive)} hint={f.lateTotal ? `${brl(f.lateTotal)} em atraso` : "nada em atraso"} tone={f.lateTotal ? "bad" : undefined} />
        <Stat label="Caixa (contas de giro)" value={brl(f.cash)} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Entradas x saídas (6 meses)" className="xl:col-span-2">
          <BarChart
            labels={f.series.map((s) => monthLabel(s.month))}
            series={[
              { name: "Entradas", color: "#34d399", values: f.series.map((s) => s.entradas) },
              { name: "Saídas", color: "#f87171", values: f.series.map((s) => s.saidas) },
            ]}
            format={(n) => brl(n)}
          />
          <div className="mt-3 grid grid-cols-6 text-center text-xs">
            {f.series.map((s) => (
              <div key={s.month}>
                <div className="text-zinc-500">{monthLabel(s.month)}</div>
                <div className={s.margem == null ? "text-zinc-500" : s.margem >= 0.35 ? "text-emerald-300" : s.margem >= 0.3 ? "text-amber-300" : "text-red-300"}>{pct(s.margem)}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Saúde financeira">
          <div className="space-y-4 text-sm">
            <div>
              <div className="flex justify-between"><span className="text-zinc-400">Reserva</span><span className="tabular-nums text-white">{brl(f.reserve)}</span></div>
              <div className="text-xs text-zinc-500 mb-1">Meta: 3 meses de custo = {brl(f.reserveGoal)} (custo médio {brl(f.avgCost)})</div>
              <Progress value={f.reserveGoal ? f.reserve / f.reserveGoal : 0} tone="bg-violet-400" />
              <div className="text-xs text-zinc-500 mt-1">{f.avgCost ? `${(f.reserve / f.avgCost).toFixed(1)} meses de fôlego` : ""}</div>
            </div>
            <div className="border-t border-white/10 pt-3">
              <div className="text-xs text-zinc-500 mb-2">Saldos por conta</div>
              {f.balances.map((b) => (
                <div key={b.id} className="flex justify-between"><span className="text-zinc-300">{b.name}</span><span className="tabular-nums">{brl(b.balance)}</span></div>
              ))}
              <div className="mt-3"><AccountForm /></div>
            </div>
          </div>
        </Card>
        <Card title="Inadimplência">
          {f.late.length === 0 ? <Empty>Ninguém em atraso.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {f.late.map((l) => (
                <li key={l.id} className="flex justify-between"><span className="text-zinc-200">{l.client}</span><span className="text-red-300 text-xs">{brl(l.amount)} · venceu {fmtDate(l.due)}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Contratos vencendo (60 dias)">
          {f.ending.length === 0 ? <Empty>Nenhum.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              {f.ending.map((c) => (
                <li key={c.id} className="flex justify-between"><span className="text-zinc-200">{c.client}</span><span className="text-amber-300 text-xs">{fmtDate(c.end, true)} · {brl(c.value)}</span></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

async function Cobrancas({ month }: { month: string }) {
  const [invoices, accounts, { clients }] = await Promise.all([
    prisma.invoice.findMany({ where: { OR: [{ competence: month }, { status: "ATRASADO" }] }, include: { client: { select: { name: true, id: true } } }, orderBy: [{ status: "asc" }, { dueDate: "asc" }] }),
    prisma.finAccount.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    lookups(),
  ]);
  const tot = (s: string) => invoices.filter((i) => i.status === s).reduce((a, i) => a + Number(i.amount), 0);
  return (
    <>
      <MonthNav month={month} tab="cobrancas" />
      <div className="grid grid-cols-3 gap-3 mb-4">
        <Stat label="Pagas" value={brl(tot("PAGO"))} tone="good" />
        <Stat label="Pendentes" value={brl(tot("PENDENTE"))} tone="warn" />
        <Stat label="Atrasadas" value={brl(tot("ATRASADO"))} tone={tot("ATRASADO") ? "bad" : undefined} />
      </div>
      <Card>
        <div className="mb-3"><NewInvoiceForm clients={clients} /></div>
        {invoices.length === 0 ? <Empty>Sem cobranças. Elas são geradas automaticamente a partir dos contratos ativos.</Empty> : (
          <Table head={["Cliente", "Descrição", "Competência", "Vencimento", "Valor", "Status", ""]}>
            {invoices.map((i) => (
              <tr key={i.id}>
                <td className="py-2 pr-3"><Link className="text-zinc-200 hover:underline" href={`/clientes/${i.client.id}?tab=financeiro`}>{i.client.name}</Link></td>
                <td className="pr-3 text-zinc-400">{i.description}</td>
                <td className="pr-3 text-zinc-400">{i.competence}</td>
                <td className="pr-3">{fmtDate(i.dueDate, true)}</td>
                <td className="pr-3 tabular-nums">{brl(Number(i.amount))}</td>
                <td className="pr-3"><Badge tone={i.status === "PAGO" ? "emerald" : i.status === "ATRASADO" ? "red" : i.status === "CANCELADO" ? "zinc" : "amber"}>{i.status.toLowerCase()}</Badge></td>
                <td>{["PENDENTE", "ATRASADO"].includes(i.status) ? <PayInvoice id={i.id} amount={Number(i.amount)} accounts={accounts.map((a) => ({ id: a.id, name: a.name }))} /> : <span className="text-xs text-zinc-500">{i.paidAt ? `pago ${fmtDate(i.paidAt)}` : ""}</span>}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

async function Lancamentos({ month }: { month: string }) {
  const from = new Date(month + "-01T00:00:00.000Z");
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + 1);
  const [tx, accounts, { clients, members }] = await Promise.all([
    prisma.transaction.findMany({ where: { date: { gte: from, lt: to } }, include: { account: true, client: { select: { name: true } }, teamMember: { select: { name: true } } }, orderBy: { date: "desc" } }),
    prisma.finAccount.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    lookups(),
  ]);
  const real = tx.filter((t) => !t.isTransfer);
  const inn = real.filter((t) => t.type === "ENTRADA").reduce((s, t) => s + Number(t.amount), 0);
  const out = real.filter((t) => t.type === "SAIDA").reduce((s, t) => s + Number(t.amount), 0);
  const byCat = Object.entries(real.filter((t) => t.type === "SAIDA").reduce<Record<string, number>>((a, t) => ((a[t.category] = (a[t.category] ?? 0) + Number(t.amount)), a), {})).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <MonthNav month={month} tab="lancamentos" />
      <Card className="mb-4">
        <TransactionForm accounts={accounts.map((a) => ({ id: a.id, name: a.name }))} clients={clients} members={members} />
      </Card>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card title={`Lançamentos · entradas ${brl(inn)} · saídas ${brl(out)} · resultado ${brl(inn - out)}`}>
          {tx.length === 0 ? <Empty>Nenhum lançamento neste mês.</Empty> : (
            <Table head={["Data", "Descrição", "Categoria", "Conta", "Valor", ""]}>
              {tx.map((t) => (
                <tr key={t.id} className={t.isTransfer ? "opacity-50" : ""}>
                  <td className="py-1.5 pr-3 text-zinc-400">{fmtDate(t.date)}</td>
                  <td className="pr-3 text-zinc-200">{t.description ?? "—"}{t.client && <span className="text-xs text-zinc-500"> · {t.client.name}</span>}{t.teamMember && <span className="text-xs text-zinc-500"> · {t.teamMember.name}</span>}</td>
                  <td className="pr-3 text-zinc-400">{t.category}</td>
                  <td className="pr-3 text-zinc-400">{t.account?.name ?? "—"}</td>
                  <td className={`pr-3 tabular-nums ${t.type === "ENTRADA" ? "text-emerald-300" : "text-red-300"}`}>{t.type === "ENTRADA" ? "+" : "−"} {brl(Number(t.amount))}</td>
                  <td><DeleteTxButton id={t.id} /></td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title="Saídas por categoria">
          {byCat.length === 0 ? <Empty>—</Empty> : (
            <ul className="space-y-2 text-sm">
              {byCat.map(([c, v]) => (
                <li key={c}>
                  <div className="flex justify-between"><span className="text-zinc-300">{c}</span><span className="tabular-nums">{brl(v)}</span></div>
                  <Progress value={out ? v / out : 0} tone="bg-red-400/70" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

async function Contratos() {
  const contracts = await prisma.contract.findMany({ include: { client: { select: { id: true, name: true } } }, orderBy: [{ status: "asc" }, { startDate: "desc" }] });
  return (
    <Card>
      {contracts.length === 0 ? <Empty>Nenhum contrato registrado. Registre na ficha de cada cliente (aba Financeiro) ou ao cadastrar um cliente novo.</Empty> : (
        <Table head={["Cliente", "Serviços", "Mensalidade", "Início", "Fim", "Pagamento", "Status"]}>
          {contracts.map((c) => (
            <tr key={c.id}>
              <td className="py-2 pr-3"><Link className="text-zinc-200 hover:underline" href={`/clientes/${c.client.id}?tab=financeiro`}>{c.client.name}</Link></td>
              <td className="pr-3 text-xs text-zinc-400">{c.services.map((s) => SERVICES[s]?.short ?? s).join(" · ") || "—"}</td>
              <td className="pr-3 tabular-nums">{brl(Number(c.monthlyValue))}</td>
              <td className="pr-3">{fmtDate(c.startDate, true)}</td>
              <td className="pr-3">{fmtDate(contractEnd(c), true)}</td>
              <td className="pr-3 text-zinc-400">{c.paymentMethod ?? "—"} · dia {c.billingDay}</td>
              <td><Badge tone={c.status === "ATIVO" ? "emerald" : "zinc"}>{c.status.toLowerCase()}</Badge></td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
