// Instagram dos clientes (contas profissionais).
// Caminho 1 (grátis, quase em tempo real): Graph API da Meta com o mesmo META_ACCESS_TOKEN dos anúncios.
//   Permissões do usuário do sistema: instagram_basic, instagram_manage_insights, pages_show_list,
//   pages_read_engagement, business_management (+ ads_read que já existe). As páginas/IG dos clientes
//   precisam estar atribuídas ao usuário do sistema no Gerenciador de Negócios da BRJ.
// Caminho 2 (pago): Windsor.ai, conector "instagram", quando não houver token da Meta.
// Somente leitura: nunca publica nem altera nada no Instagram.
import { prisma } from "@/lib/prisma";
import { addDays, dayUTC, todayKey } from "../format";
import { windsorFetch } from "./sources";

const GRAPH = process.env.META_GRAPH_URL || "https://graph.facebook.com/v21.0";
const norm = (s: string | null | undefined) => (s ?? "").replace(/^@/, "").replace(/\/+$/, "").split("/").pop()!.trim().toLowerCase();

type Res = { accounts: number; posts: number; rows: number; linked: number; errors: string[] };

async function g(path: string, params: Record<string, string>, token: string) {
  const q = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${GRAPH}/${path}?${q}`, { cache: "no-store" });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json;
}

async function metric(clientId: string, accountId: string, metricName: string, date: string, value: number) {
  await prisma.metric.upsert({
    where: { source_accountId_metric_date: { source: "INSTAGRAM", accountId, metric: metricName, date: dayUTC(date) } },
    create: { clientId, source: "INSTAGRAM", accountId, metric: metricName, date: dayUTC(date), value },
    update: { value, clientId },
  });
}

function typeOf(mediaType?: string, product?: string) {
  if (product === "REELS") return "REELS";
  if (product === "STORY") return "STORY";
  if (mediaType === "CAROUSEL_ALBUM") return "CAROUSEL";
  if (mediaType === "VIDEO") return "REELS";
  return "FEED";
}

/** Liga cada cliente à conta do Instagram pelo @ (páginas que o token enxerga). */
async function discover(token: string): Promise<number> {
  const clients = await prisma.client.findMany({ where: { igUserId: null, instagram: { not: null }, status: { not: "ENCERRADO" } }, select: { id: true, instagram: true } });
  if (!clients.length) return 0;
  const found: { id: string; username: string }[] = [];
  let next: string | null = `${GRAPH}/me/accounts?${new URLSearchParams({ fields: "name,instagram_business_account{id,username}", limit: "100", access_token: token })}`;
  for (let i = 0; next && i < 10; i++) {
    const json: { data?: { instagram_business_account?: { id: string; username: string } }[]; paging?: { next?: string }; error?: { message: string } } = await fetch(next, { cache: "no-store" }).then((r) => r.json());
    if (json.error) throw new Error(json.error.message);
    for (const pg of json.data ?? []) if (pg.instagram_business_account) found.push(pg.instagram_business_account);
    next = json.paging?.next ?? null;
  }
  let linked = 0;
  for (const c of clients) {
    const hit = found.find((f) => norm(f.username) === norm(c.instagram));
    if (hit) {
      await prisma.client.update({ where: { id: c.id }, data: { igUserId: hit.id } });
      linked++;
    }
  }
  return linked;
}

export async function syncInstagram(days = 7): Promise<Res> {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) {
    if (process.env.WINDSOR_API_KEY) return syncInstagramViaWindsor(days);
    return { accounts: 0, posts: 0, rows: 0, linked: 0, errors: ["META_ACCESS_TOKEN e WINDSOR_API_KEY ausentes (Instagram)"] };
  }
  const errors: string[] = [];
  let linked = 0;
  try {
    linked = await discover(token);
  } catch (e) {
    errors.push(`Descoberta das contas: ${(e as Error).message}`);
  }
  const clients = await prisma.client.findMany({ where: { igUserId: { not: null }, status: { not: "ENCERRADO" } }, select: { id: true, name: true, igUserId: true } });
  const today = todayKey();
  const sinceDate = addDays(dayUTC(today), -(days - 1));
  let rows = 0;
  let posts = 0;
  for (const c of clients) {
    const ig = c.igUserId!;
    try {
      // seguidores e total de posts (foto do dia)
      const info = await g(ig, { fields: "followers_count,media_count,username" }, token);
      await metric(c.id, ig, "followers", today, Number(info.followers_count) || 0);
      await metric(c.id, ig, "media_count", today, Number(info.media_count) || 0);
      rows += 2;

      // série diária: alcance e novos seguidores (o Instagram não entrega o dia de hoje fechado)
      const since = Math.floor(sinceDate.getTime() / 1000);
      const until = Math.floor(addDays(dayUTC(today), 1).getTime() / 1000);
      try {
        const ts = await g(`${ig}/insights`, { metric: "reach,follower_count", period: "day", since: String(since), until: String(until) }, token);
        for (const m of ts.data ?? []) {
          for (const v of m.values ?? []) {
            const date = String(v.end_time).slice(0, 10);
            // end_time é o fim do dia (meia-noite seguinte, horário do Pacífico): o dia medido é o anterior
            const day = addDays(dayUTC(date), -1).toISOString().slice(0, 10);
            await metric(c.id, ig, m.name === "follower_count" ? "new_followers" : "reach", day, Number(v.value) || 0);
            rows++;
          }
        }
      } catch (e) {
        errors.push(`${c.name} (série): ${(e as Error).message}`);
      }

      // totais por dia (métricas que a Meta só dá como total do período)
      for (let d = 0; d < Math.min(days, 3); d++) {
        const day = addDays(dayUTC(today), -d);
        const s = Math.floor(day.getTime() / 1000);
        try {
          const tv = await g(
            `${ig}/insights`,
            { metric: "accounts_engaged,total_interactions,profile_views,website_clicks,views", period: "day", metric_type: "total_value", since: String(s), until: String(s + 86400) },
            token
          );
          for (const m of tv.data ?? []) {
            await metric(c.id, ig, m.name, day.toISOString().slice(0, 10), Number(m.total_value?.value) || 0);
            rows++;
          }
        } catch {
          // alguma métrica não disponível para a conta: segue sem ela
        }
      }

      // posts recentes com métricas
      const media = await g(`${ig}/media`, { fields: "id,caption,media_type,media_product_type,timestamp,permalink,thumbnail_url,media_url,like_count,comments_count", limit: "40" }, token);
      const limitDate = addDays(dayUTC(today), -45);
      for (const m of media.data ?? []) {
        const postedAt = new Date(m.timestamp);
        if (postedAt < limitDate) continue;
        const type = typeOf(m.media_type, m.media_product_type);
        const ins: Record<string, number> = {};
        try {
          const r = await g(`${m.id}/insights`, { metric: type === "STORY" ? "reach,views,shares,total_interactions" : "reach,saved,shares,views,total_interactions" }, token);
          for (const x of r.data ?? []) ins[x.name] = Number(x.values?.[0]?.value ?? x.total_value?.value) || 0;
        } catch {
          try {
            const r = await g(`${m.id}/insights`, { metric: "reach,saved" }, token);
            for (const x of r.data ?? []) ins[x.name] = Number(x.values?.[0]?.value) || 0;
          } catch {
            /* post sem insights (ex.: muito antigo ou de antes de virar conta profissional) */
          }
        }
        const data = {
          clientId: c.id,
          accountId: ig,
          type,
          caption: m.caption ?? null,
          permalink: m.permalink ?? null,
          thumbnailUrl: m.thumbnail_url ?? m.media_url ?? null,
          postedAt,
          likes: Number(m.like_count) || 0,
          comments: Number(m.comments_count) || 0,
          reach: ins.reach ?? null,
          saved: ins.saved ?? null,
          shares: ins.shares ?? null,
          views: ins.views ?? null,
          interactions: ins.total_interactions ?? null,
        };
        await prisma.socialPost.upsert({ where: { id: m.id }, create: { id: m.id, ...data }, update: data });
        posts++;
      }
    } catch (e) {
      errors.push(`${c.name}: ${(e as Error).message}`);
    }
  }
  return { accounts: clients.length, posts, rows, linked, errors };
}

/** Mesmo resultado pelo Windsor.ai (conector "instagram"). Conta = id do Instagram no cliente (igUserId). */
async function syncInstagramViaWindsor(days: number): Promise<Res> {
  const clients = await prisma.client.findMany({ where: { igUserId: { not: null }, status: { not: "ENCERRADO" } }, select: { id: true, name: true, igUserId: true } });
  const to = todayKey();
  const from = addDays(dayUTC(to), -(days - 1)).toISOString().slice(0, 10);
  const errors: string[] = [];
  let rows = 0;
  let posts = 0;
  for (const c of clients) {
    const ig = c.igUserId!;
    try {
      const acc = await windsorFetch("instagram", ig, from, to, ["date", "followers_count", "follower_count_1d", "reach_1d", "total_interactions", "accounts_engaged", "views", "profile_links_taps"]);
      for (const d of acc) {
        const date = String(d.date).slice(0, 10);
        const map: Record<string, string> = { followers_count: "followers", follower_count_1d: "new_followers", reach_1d: "reach", total_interactions: "total_interactions", accounts_engaged: "accounts_engaged", views: "views", profile_links_taps: "website_clicks" };
        for (const [k, name] of Object.entries(map)) {
          if (d[k] == null) continue;
          await metric(c.id, ig, name, date, Number(d[k]) || 0);
          rows++;
        }
      }
      const media = await windsorFetch("instagram", ig, addDays(dayUTC(to), -45).toISOString().slice(0, 10), to, [
        "media_id", "media_caption", "media_permalink", "timestamp", "media_type", "media_thumbnail_url",
        "media_total_like_count", "media_total_comments_count", "media_reach", "media_saved", "media_shares", "media_views",
      ]);
      for (const m of media) {
        if (!m.media_id) continue;
        const data = {
          clientId: c.id,
          accountId: ig,
          type: typeOf(String(m.media_type ?? "")),
          caption: (m.media_caption as string) ?? null,
          permalink: (m.media_permalink as string) ?? null,
          thumbnailUrl: (m.media_thumbnail_url as string) ?? null,
          postedAt: new Date(String(m.timestamp)),
          likes: Number(m.media_total_like_count) || 0,
          comments: Number(m.media_total_comments_count) || 0,
          reach: m.media_reach != null ? Number(m.media_reach) : null,
          saved: m.media_saved != null ? Number(m.media_saved) : null,
          shares: m.media_shares != null ? Number(m.media_shares) : null,
          views: m.media_views != null ? Number(m.media_views) : null,
          interactions: null,
        };
        await prisma.socialPost.upsert({ where: { id: String(m.media_id) }, create: { id: String(m.media_id), ...data }, update: data });
        posts++;
      }
    } catch (e) {
      errors.push(`${c.name} (Windsor): ${(e as Error).message}`);
    }
  }
  return { accounts: clients.length, posts, rows, linked: 0, errors };
}
