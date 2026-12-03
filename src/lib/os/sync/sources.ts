import { prisma } from "@/lib/prisma";
import { addDays, dayUTC, todayKey, TZ } from "../format";

const GRAPH = "https://graph.facebook.com/v21.0";

type Row = { clientId: string | null; source: string; accountId: string; metric: string; date: string; value: number };

async function upsertMetrics(rows: Row[]): Promise<number> {
  for (const r of rows) {
    await prisma.metric.upsert({
      where: { source_accountId_metric_date: { source: r.source, accountId: r.accountId, metric: r.metric, date: dayUTC(r.date) } },
      create: { clientId: r.clientId, source: r.source, accountId: r.accountId, metric: r.metric, date: dayUTC(r.date), value: r.value },
      update: { value: r.value, clientId: r.clientId },
    });
  }
  return rows.length;
}

function actionSum(list: { action_type: string; value: string }[] | undefined, types: string[]): number {
  if (!list) return 0;
  // pega o primeiro tipo que existir (evita contar lead duas vezes: lead + onsite_conversion.lead_grouped)
  for (const t of types) {
    const f = list.find((a) => a.action_type === t);
    if (f) return Number(f.value) || 0;
  }
  return 0;
}

const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];
const CONV_TYPES = ["onsite_conversion.messaging_conversation_started_7d"];
const PURCHASE_TYPES = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];

/**
 * Meta Ads via Graph API (token de usuário do sistema em META_ACCESS_TOKEN).
 * Puxa os últimos `days` dias, um registro por dia por conta. Somente leitura: nunca altera campanhas.
 */
export async function syncMetaAds(days = 7): Promise<{ accounts: number; rows: number; errors: string[] }> {
  const token = process.env.META_ACCESS_TOKEN;
  const accounts = await prisma.adAccount.findMany({ where: { active: true, platform: "META" } });
  if (!token) {
    if (process.env.WINDSOR_API_KEY) return syncMetaAdsViaWindsor(accounts, days);
    return { accounts: 0, rows: 0, errors: ["META_ACCESS_TOKEN e WINDSOR_API_KEY ausentes"] };
  }
  const until = todayKey();
  const since = addDays(dayUTC(until), -(days - 1)).toISOString().slice(0, 10);
  const errors: string[] = [];
  let rows = 0;
  for (const acc of accounts) {
    try {
      const params = new URLSearchParams({
        level: "account",
        time_increment: "1",
        time_range: JSON.stringify({ since, until }),
        fields: "spend,impressions,reach,clicks,actions,action_values",
        limit: "100",
        access_token: token,
      });
      const res = await fetch(`${GRAPH}/act_${acc.id}/insights?${params}`, { cache: "no-store" });
      const json = await res.json();
      if (json.error) throw new Error(json.error.message);
      const out: Row[] = [];
      for (const d of json.data ?? []) {
        const date = d.date_start as string;
        const base = { clientId: acc.clientId, source: "META_ADS", accountId: acc.id, date };
        out.push(
          { ...base, metric: "spend", value: Number(d.spend) || 0 },
          { ...base, metric: "impressions", value: Number(d.impressions) || 0 },
          { ...base, metric: "reach", value: Number(d.reach) || 0 },
          { ...base, metric: "clicks", value: Number(d.clicks) || 0 },
          { ...base, metric: "leads", value: actionSum(d.actions, LEAD_TYPES) },
          { ...base, metric: "conversas", value: actionSum(d.actions, CONV_TYPES) },
          { ...base, metric: "purchases", value: actionSum(d.actions, PURCHASE_TYPES) },
          { ...base, metric: "revenue", value: actionSum(d.action_values, PURCHASE_TYPES) }
        );
      }
      rows += await upsertMetrics(out);
      // status da conta
      const st = await fetch(`${GRAPH}/act_${acc.id}?fields=account_status,name&access_token=${token}`, { cache: "no-store" }).then((r) => r.json());
      if (!st.error) {
        const map: Record<number, string> = { 1: "ATIVA", 2: "DESATIVADA", 3: "PAGAMENTO PENDENTE", 7: "EM ANÁLISE", 9: "EM CARÊNCIA", 101: "FECHADA" };
        await prisma.adAccount.update({ where: { id: acc.id }, data: { status: map[st.account_status] ?? String(st.account_status) } });
      }
    } catch (e) {
      errors.push(`${acc.name}: ${(e as Error).message}`);
    }
  }
  return { accounts: accounts.length, rows, errors };
}

/** Plano B: mesmas métricas pelo conector "facebook" do Windsor.ai. */
async function syncMetaAdsViaWindsor(accounts: { id: string; clientId: string | null; name: string }[], days: number) {
  const errors: string[] = [];
  let rows = 0;
  const to = todayKey();
  const from = addDays(dayUTC(to), -(days - 1)).toISOString().slice(0, 10);
  for (const acc of accounts) {
    try {
      const data = await windsorFetch("facebook", acc.id, from, to, [
        "spend",
        "impressions",
        "reach",
        "clicks",
        "actions_lead",
        "actions_onsite_conversion_messaging_conversation_started_7d",
        "actions_purchase",
        "action_values_purchase",
      ]);
      const out: Row[] = [];
      for (const d of data) {
        const base = { clientId: acc.clientId, source: "META_ADS", accountId: acc.id, date: String(d.date) };
        out.push(
          { ...base, metric: "spend", value: Number(d.spend) || 0 },
          { ...base, metric: "impressions", value: Number(d.impressions) || 0 },
          { ...base, metric: "reach", value: Number(d.reach) || 0 },
          { ...base, metric: "clicks", value: Number(d.clicks) || 0 },
          { ...base, metric: "leads", value: Number(d.actions_lead) || 0 },
          { ...base, metric: "conversas", value: Number(d.actions_onsite_conversion_messaging_conversation_started_7d) || 0 },
          { ...base, metric: "purchases", value: Number(d.actions_purchase) || 0 },
          { ...base, metric: "revenue", value: Number(d.action_values_purchase) || 0 }
        );
      }
      rows += await upsertMetrics(out);
    } catch (e) {
      errors.push(`${acc.name} (Windsor): ${(e as Error).message}`);
    }
  }
  return { accounts: accounts.length, rows, errors };
}

/**
 * CQC: eventos do conjunto de dados (pixel/API de Conversões) do cliente, por dia e por evento.
 * Endpoint /{dataset}/stats?aggregation=event devolve janelas de 1h; somamos no dia de São Paulo.
 */
export async function syncCqc(days = 7): Promise<{ datasets: number; rows: number; errors: string[] }> {
  const token = process.env.META_ACCESS_TOKEN;
  const accs = await prisma.adAccount.findMany({ where: { datasetId: { not: null }, active: true } });
  if (!token) return { datasets: 0, rows: 0, errors: accs.length ? ["META_ACCESS_TOKEN ausente (CQC)"] : [] };
  const errors: string[] = [];
  let rows = 0;
  const end = Math.floor(Date.now() / 1000);
  const start = end - days * 86400;
  for (const acc of accs) {
    try {
      const daily = new Map<string, number>(); // "YYYY-MM-DD|Evento" -> count
      let url: string | null = `${GRAPH}/${acc.datasetId}/stats?aggregation=event&start_time=${start}&end_time=${end}&access_token=${token}`;
      let pages = 0;
      while (url && pages < 20) {
        const json: { data?: { start_time: string; data: { value: string; count: number }[] }[]; paging?: { next?: string }; error?: { message: string } } =
          await fetch(url, { cache: "no-store" }).then((r) => r.json());
        if (json.error) throw new Error(json.error.message);
        for (const bucket of json.data ?? []) {
          const day = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(bucket.start_time));
          for (const ev of bucket.data ?? []) {
            const k = `${day}|${ev.value}`;
            daily.set(k, (daily.get(k) ?? 0) + Number(ev.count || 0));
          }
        }
        url = json.paging?.next ?? null;
        pages++;
      }
      const out: Row[] = Array.from(daily.entries()).map(([k, v]) => {
        const [date, metric] = k.split("|");
        return { clientId: acc.clientId, source: "CQC", accountId: acc.datasetId!, metric, date, value: v };
      });
      rows += await upsertMetrics(out);
    } catch (e) {
      errors.push(`CQC ${acc.name}: ${(e as Error).message}`);
    }
  }
  return { datasets: accs.length, rows, errors };
}

export async function windsorFetch(connector: string, account: string, from: string, to: string, fields: string[]): Promise<Record<string, unknown>[]> {
  const key = process.env.WINDSOR_API_KEY;
  if (!key) throw new Error("WINDSOR_API_KEY ausente");
  const params = new URLSearchParams({
    api_key: key,
    date_from: from,
    date_to: to,
    fields: ["date", "account_id", ...fields].join(","),
    select_accounts: `${connector}__${account}`,
  });
  const res = await fetch(`https://connectors.windsor.ai/${connector}?${params}`, { cache: "no-store" });
  const json = await res.json();
  if (json.error) throw new Error(typeof json.error === "string" ? json.error : JSON.stringify(json.error));
  return (json.data ?? []) as Record<string, unknown>[];
}

/**
 * Outras ferramentas do cliente via Windsor (Instagram, Google Meu Negócio, GA4, TikTok...).
 * Configuração no cliente: tools.windsor = [{ connector: "instagram", account: "1784...", fields: ["follower_count","reach"] }]
 */
export async function syncWindsorTools(days = 7): Promise<{ sources: number; rows: number; errors: string[] }> {
  if (!process.env.WINDSOR_API_KEY) return { sources: 0, rows: 0, errors: [] };
  const clients = await prisma.client.findMany({ where: { status: { in: ["ATIVO", "ONBOARDING"] } }, select: { id: true, name: true, tools: true } });
  const to = todayKey();
  const from = addDays(dayUTC(to), -(days - 1)).toISOString().slice(0, 10);
  const errors: string[] = [];
  let rows = 0;
  let sources = 0;
  for (const c of clients) {
    const cfg = ((c.tools as { windsor?: { connector: string; account: string; fields: string[] }[] } | null)?.windsor ?? []).filter(
      (w) => w.connector && w.account && w.fields?.length
    );
    for (const w of cfg) {
      sources++;
      try {
        const data = await windsorFetch(w.connector, w.account, from, to, w.fields);
        const out: Row[] = [];
        for (const d of data) {
          for (const f of w.fields) {
            const v = Number(d[f]);
            if (!isFinite(v)) continue;
            out.push({ clientId: c.id, source: `WINDSOR_${w.connector.toUpperCase()}`, accountId: w.account, metric: f, date: String(d.date), value: v });
          }
        }
        rows += await upsertMetrics(out);
      } catch (e) {
        errors.push(`${c.name} / ${w.connector}: ${(e as Error).message}`);
      }
    }
  }
  return { sources, rows, errors };
}
