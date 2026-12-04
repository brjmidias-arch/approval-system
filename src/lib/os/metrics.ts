import { prisma } from "@/lib/prisma";
import { addDays, dayUTC, todayKey } from "./format";

export type AdTotals = {
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  leads: number;
  conversas: number;
  purchases: number;
  revenue: number;
  results: number; // leads + conversas (o "resultado" que a BRJ acompanha)
  cpr: number | null; // custo por resultado
  ctr: number | null;
};

export function emptyTotals(): AdTotals {
  return { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, conversas: 0, purchases: 0, revenue: 0, results: 0, cpr: null, ctr: null };
}

function finish(t: AdTotals): AdTotals {
  t.results = t.leads + t.conversas;
  t.cpr = t.results > 0 ? t.spend / t.results : null;
  t.ctr = t.impressions > 0 ? t.clicks / t.impressions : null;
  return t;
}

/** Totais de Meta Ads por conta num intervalo [from, to] (datas UTC de dia). */
export async function adTotalsByAccount(from: Date, to: Date, accountIds?: string[]): Promise<Record<string, AdTotals>> {
  const rows = await prisma.metric.groupBy({
    by: ["accountId", "metric"],
    where: { source: "META_ADS", date: { gte: from, lte: to }, ...(accountIds ? { accountId: { in: accountIds } } : {}) },
    _sum: { value: true },
  });
  const out: Record<string, AdTotals> = {};
  for (const r of rows) {
    const t = (out[r.accountId] ??= emptyTotals());
    const v = r._sum.value ?? 0;
    if (r.metric in t) (t as unknown as Record<string, number>)[r.metric] += v;
  }
  for (const k of Object.keys(out)) finish(out[k]);
  return out;
}

export function sumTotals(list: AdTotals[]): AdTotals {
  const t = emptyTotals();
  for (const x of list) {
    t.spend += x.spend; t.impressions += x.impressions; t.reach += x.reach; t.clicks += x.clicks;
    t.leads += x.leads; t.conversas += x.conversas; t.purchases += x.purchases; t.revenue += x.revenue;
  }
  return finish(t);
}

/** Série diária de uma métrica (para gráficos). */
export async function dailySeries(opts: {
  source: string;
  metric: string;
  days: number;
  accountIds?: string[];
  clientId?: string;
}): Promise<{ date: string; value: number }[]> {
  const to = dayUTC(todayKey());
  const from = addDays(to, -(opts.days - 1));
  const rows = await prisma.metric.groupBy({
    by: ["date"],
    where: {
      source: opts.source,
      metric: opts.metric,
      date: { gte: from, lte: to },
      ...(opts.accountIds ? { accountId: { in: opts.accountIds } } : {}),
      ...(opts.clientId ? { clientId: opts.clientId } : {}),
    },
    _sum: { value: true },
  });
  const map = new Map(rows.map((r) => [r.date.toISOString().slice(0, 10), r._sum.value ?? 0]));
  const out: { date: string; value: number }[] = [];
  for (let i = 0; i < opts.days; i++) {
    const d = addDays(from, i).toISOString().slice(0, 10);
    out.push({ date: d, value: map.get(d) ?? 0 });
  }
  return out;
}

/** Eventos do CQC (conjunto de dados) por nome de evento no intervalo. */
export async function cqcByEvent(datasetId: string, from: Date, to: Date): Promise<Record<string, number>> {
  const rows = await prisma.metric.groupBy({
    by: ["metric"],
    where: { source: "CQC", accountId: datasetId, date: { gte: from, lte: to } },
    _sum: { value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.metric, r._sum.value ?? 0]));
}

/** Últimos valores das métricas de outras ferramentas (Windsor: Instagram, GMN, GA4...). */
export async function toolMetrics(clientId: string, days = 30) {
  const to = dayUTC(todayKey());
  const from = addDays(to, -(days - 1));
  const rows = await prisma.metric.groupBy({
    by: ["source", "metric"],
    where: { clientId, source: { notIn: ["META_ADS", "CQC", "INSTAGRAM"] }, date: { gte: from, lte: to } },
    _sum: { value: true },
    _max: { value: true },
  });
  return rows.map((r) => ({ source: r.source, metric: r.metric, sum: r._sum.value ?? 0, max: r._max.value ?? 0 }));
}
