// Resultados de todos os clientes: Instagram (social media) + Meta Ads (tráfego) + Google Meu Negócio (Windsor).
import { prisma } from "@/lib/prisma";
import { addDays, dayUTC, todayKey } from "./format";
import { adTotalsByAccount, emptyTotals, sumTotals, type AdTotals } from "./metrics";

export type SocialTotals = {
  followers: number | null;
  followersGain: number | null; // ganho no período
  reach: number;
  interactions: number;
  views: number;
  profileViews: number;
  websiteClicks: number;
  engagementRate: number | null; // interações / alcance
  posts: number;
  reels: number;
  lastPost: Date | null;
};

export type ClientResult = {
  id: string;
  name: string;
  code: string | null;
  color: string | null;
  services: string[];
  instagram: string | null;
  igLinked: boolean;
  adAccounts: number;
  social: SocialTotals | null;
  socialPrev: SocialTotals | null;
  ads: AdTotals | null;
  adsPrev: AdTotals | null;
  gmn: Record<string, number> | null;
};

const sum = (rows: { metric: string; _sum: { value: number | null } }[], m: string) => rows.filter((r) => r.metric === m).reduce((s, r) => s + (r._sum.value ?? 0), 0);

async function socialTotals(clientIds: string[], from: Date, to: Date) {
  const [rows, followersRows, posts] = await Promise.all([
    prisma.metric.groupBy({
      by: ["clientId", "metric"],
      where: { source: "INSTAGRAM", clientId: { in: clientIds }, date: { gte: from, lte: to }, metric: { in: ["reach", "total_interactions", "views", "profile_views", "website_clicks", "new_followers"] } },
      _sum: { value: true },
    }),
    prisma.metric.findMany({
      where: { source: "INSTAGRAM", clientId: { in: clientIds }, metric: "followers", date: { gte: addDays(from, -1), lte: to } },
      orderBy: { date: "asc" },
      select: { clientId: true, date: true, value: true },
    }),
    prisma.socialPost.findMany({
      where: { clientId: { in: clientIds }, postedAt: { gte: from, lt: addDays(to, 1) }, type: { not: "STORY" } },
      select: { clientId: true, type: true, postedAt: true, likes: true, comments: true, saved: true, shares: true },
    }),
  ]);
  const out: Record<string, SocialTotals> = {};
  for (const id of clientIds) {
    const r = rows.filter((x) => x.clientId === id);
    const f = followersRows.filter((x) => x.clientId === id);
    const p = posts.filter((x) => x.clientId === id);
    if (!r.length && !f.length && !p.length) continue;
    const reach = sum(r, "reach");
    // interações: da conta; se não houver, soma dos posts do período
    let interactions = sum(r, "total_interactions");
    if (!interactions) interactions = p.reduce((s, x) => s + x.likes + x.comments + (x.saved ?? 0) + (x.shares ?? 0), 0);
    const last = f.at(-1)?.value ?? null;
    const first = f.length > 1 ? f[0].value : null;
    const gainFromSeries = sum(r, "new_followers");
    out[id] = {
      followers: last,
      followersGain: first != null && last != null ? last - first : gainFromSeries || null,
      reach,
      interactions,
      views: sum(r, "views"),
      profileViews: sum(r, "profile_views"),
      websiteClicks: sum(r, "website_clicks"),
      engagementRate: reach > 0 ? interactions / reach : null,
      posts: p.length,
      reels: p.filter((x) => x.type === "REELS").length,
      lastPost: p.length ? p.reduce((a, b) => (a.postedAt > b.postedAt ? a : b)).postedAt : null,
    };
  }
  return out;
}

export async function allResults(days: number): Promise<{ clients: ClientResult[]; from: Date; to: Date }> {
  const to = dayUTC(todayKey());
  const from = addDays(to, -(days - 1));
  const pTo = addDays(from, -1);
  const pFrom = addDays(pTo, -(days - 1));
  const clients = await prisma.client.findMany({
    where: { status: { in: ["ATIVO", "ONBOARDING"] } },
    include: { adAccounts: { where: { active: true }, select: { id: true } } },
    orderBy: { name: "asc" },
  });
  const ids = clients.map((c) => c.id);
  const [soc, socPrev, ads, adsPrev, lastPosts, gmnRows] = await Promise.all([
    socialTotals(ids, from, to),
    socialTotals(ids, pFrom, pTo),
    adTotalsByAccount(from, to),
    adTotalsByAccount(pFrom, pTo),
    prisma.socialPost.groupBy({ by: ["clientId"], where: { clientId: { in: ids }, type: { not: "STORY" } }, _max: { postedAt: true } }),
    prisma.metric.groupBy({ by: ["clientId", "metric"], where: { source: "WINDSOR_GOOGLE_MY_BUSINESS", clientId: { in: ids }, date: { gte: from, lte: to } }, _sum: { value: true } }),
  ]);
  return {
    from,
    to,
    clients: clients.map((c) => {
      const accIds = c.adAccounts.map((a) => a.id);
      const a = accIds.length ? sumTotals(accIds.map((id) => ads[id] ?? emptyTotals())) : null;
      const ap = accIds.length ? sumTotals(accIds.map((id) => adsPrev[id] ?? emptyTotals())) : null;
      const s = soc[c.id] ?? null;
      if (s) s.lastPost = lastPosts.find((x) => x.clientId === c.id)?._max.postedAt ?? s.lastPost;
      const g = gmnRows.filter((r) => r.clientId === c.id);
      return {
        id: c.id,
        name: c.name,
        code: c.code,
        color: c.color,
        services: c.services,
        instagram: igHandle(c.instagram),
        igLinked: !!c.igUserId,
        adAccounts: accIds.length,
        social: s,
        socialPrev: socPrev[c.id] ?? null,
        ads: a,
        adsPrev: ap,
        gmn: g.length ? Object.fromEntries(g.map((r) => [r.metric, r._sum.value ?? 0])) : null,
      };
    }),
  };
}

/** @perfil a partir do que estiver cadastrado (@, link ou nome). */
export function igHandle(v: string | null | undefined): string | null {
  if (!v) return null;
  const h = v.trim().replace(/\/+$/, "").split("/").pop()!.replace(/^@/, "");
  return h ? "@" + h : null;
}

export async function topPosts(days: number, clientId?: string, take = 12) {
  const from = addDays(dayUTC(todayKey()), -(days - 1));
  return prisma.socialPost.findMany({
    where: { postedAt: { gte: from }, type: { not: "STORY" }, ...(clientId ? { clientId } : {}) },
    orderBy: [{ reach: { sort: "desc", nulls: "last" } }, { likes: "desc" }],
    take,
    include: { client: { select: { name: true, color: true } } },
  });
}

export async function instagramSeries(clientId: string, days: number) {
  const to = dayUTC(todayKey());
  const from = addDays(to, -(days - 1));
  const rows = await prisma.metric.findMany({
    where: { source: "INSTAGRAM", clientId, date: { gte: from, lte: to }, metric: { in: ["followers", "reach", "total_interactions"] } },
    orderBy: { date: "asc" },
  });
  const series = (m: string, carry = false) => {
    const mine = rows.filter((x) => x.metric === m);
    const out: { date: string; value: number }[] = [];
    // seguidores: antes da primeira medição repete o primeiro valor (não desenha queda para zero)
    let last = carry && mine.length ? mine[0].value : 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(from, i).toISOString().slice(0, 10);
      const r = mine.find((x) => x.date.toISOString().slice(0, 10) === d);
      if (r) last = r.value;
      out.push({ date: d, value: r ? r.value : carry ? last : 0 });
    }
    // série só começa no primeiro dia com dado (antes disso o Instagram ainda não estava ligado)
    const firstIdx = carry ? 0 : Math.max(0, out.findIndex((x) => x.value > 0));
    return out.slice(firstIdx);
  };
  return { followers: series("followers", true), reach: series("reach"), interactions: series("total_interactions") };
}
