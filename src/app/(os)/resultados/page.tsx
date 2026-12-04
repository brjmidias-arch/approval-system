import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { allResults, topPosts, type ClientResult } from "@/lib/os/results";
import { lastSync } from "@/lib/os/data";
import { brl, fmtDate, num, pct } from "@/lib/os/format";
import { SERVICES } from "@/lib/os/constants";
import { Card, Delta, Empty, PageHeader, Stat, Table, Tabs } from "@/components/os/ui";
import SyncButton from "@/components/os/SyncButton";
import InstagramLink from "@/components/os/InstagramLink";

export const dynamic = "force-dynamic";

const PERIODS = [7, 14, 30];
const TYPE_LABEL: Record<string, string> = { REELS: "Reels", FEED: "Post", CAROUSEL: "Carrossel", STORY: "Story" };

export default async function ResultadosPage({ searchParams }: { searchParams: { dias?: string; tab?: string } }) {
  const days = PERIODS.includes(Number(searchParams.dias)) ? Number(searchParams.dias) : 7;
  const tab = searchParams.tab ?? "social";
  const [{ clients }, sync, posts] = await Promise.all([allResults(days), lastSync(), topPosts(days)]);
  const withSocial = clients.filter((c) => c.social);
  const withAds = clients.filter((c) => c.ads);
  const s = (f: (c: ClientResult) => number | null | undefined, list = clients) => list.reduce((a, c) => a + (f(c) ?? 0), 0);
  const spend = s((c) => c.ads?.spend);
  const results = s((c) => c.ads?.results);
  const base = `/resultados?dias=${days}`;

  return (
    <>
      <PageHeader
        title="Resultados dos clientes"
        subtitle="Instagram, anúncios e Google de todos os clientes num lugar só. Atualiza de hora em hora; o botão roda na hora."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-white/10 p-0.5">
              {PERIODS.map((p) => (
                <Link key={p} href={`/resultados?dias=${p}&tab=${tab}`} className={`rounded-md px-2.5 py-1 text-sm ${p === days ? "bg-white/10 text-white" : "text-zinc-400"}`}>
                  {p} dias
                </Link>
              ))}
            </div>
            <SyncButton last={sync} metricsOnly />
          </div>
        }
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Stat label="Seguidores ganhos" value={num(s((c) => c.social?.followersGain, withSocial))} hint={`${withSocial.length} perfis medidos`} />
        <Stat label="Alcance (Instagram)" value={num(s((c) => c.social?.reach, withSocial))} hint={<Delta cur={s((c) => c.social?.reach, withSocial)} prev={s((c) => c.socialPrev?.reach, withSocial)} />} />
        <Stat label="Interações" value={num(s((c) => c.social?.interactions, withSocial))} hint={<Delta cur={s((c) => c.social?.interactions, withSocial)} prev={s((c) => c.socialPrev?.interactions, withSocial)} />} />
        <Stat label="Posts publicados" value={num(s((c) => c.social?.posts, withSocial))} hint={`${num(s((c) => c.social?.reels, withSocial))} reels`} />
        <Stat label="Investido em anúncios" value={brl(spend)} hint={<Delta cur={spend} prev={s((c) => c.adsPrev?.spend, withAds)} />} />
        <Stat label="Resultados (leads + conversas)" value={num(results)} hint={<Delta cur={results} prev={s((c) => c.adsPrev?.results, withAds)} />} />
        <Stat label="Custo por resultado" value={results ? brl(spend / results) : "—"} hint={`${withAds.length} clientes com anúncio`} />
      </div>

      <Tabs
        items={[
          { key: "social", label: "Social media" },
          { key: "trafego", label: "Tráfego" },
          { key: "posts", label: "Melhores posts" },
          { key: "conexoes", label: "Conexões" },
        ]}
        active={tab}
        base={base}
      />

      {tab === "social" && (
        <Card>
          {withSocial.length === 0 ? (
            <Empty>Nenhum Instagram com dados ainda. Veja a aba Conexões.</Empty>
          ) : (
            <Table head={["Cliente", "Seguidores", "Ganho", "Alcance", "", "Interações", "Engaj.", "Posts", "Último post"]}>
              {withSocial
                .sort((a, b) => (b.social!.reach ?? 0) - (a.social!.reach ?? 0))
                .map((c) => {
                  const so = c.social!;
                  const daysSince = so.lastPost ? Math.floor((Date.now() - so.lastPost.getTime()) / 86400000) : null;
                  return (
                    <tr key={c.id}>
                      <td className="py-2 pr-3">
                        <Link href={`/clientes/${c.id}?tab=resultados`} className="text-zinc-100 hover:underline">
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: c.color || "#a78bfa" }} />
                          {c.name}
                        </Link>
                        <div className="text-[11px] text-zinc-500">{c.instagram}</div>
                      </td>
                      <td className="pr-3 tabular-nums">{so.followers != null ? num(so.followers) : "—"}</td>
                      <td className={`pr-3 tabular-nums ${(so.followersGain ?? 0) > 0 ? "text-emerald-300" : (so.followersGain ?? 0) < 0 ? "text-red-300" : "text-zinc-400"}`}>
                        {so.followersGain != null ? `${so.followersGain > 0 ? "+" : ""}${num(so.followersGain)}` : "—"}
                      </td>
                      <td className="pr-1 tabular-nums">{num(so.reach)}</td>
                      <td className="pr-3 text-xs"><Delta cur={so.reach} prev={c.socialPrev?.reach ?? null} /></td>
                      <td className="pr-3 tabular-nums">{num(so.interactions)}</td>
                      <td className="pr-3 tabular-nums text-zinc-300">{pct(so.engagementRate, 1)}</td>
                      <td className="pr-3 tabular-nums">{so.posts}{so.reels ? <span className="text-[11px] text-zinc-500"> ({so.reels} reels)</span> : null}</td>
                      <td className={`pr-3 whitespace-nowrap ${daysSince != null && daysSince > 4 ? "text-amber-300" : "text-zinc-400"}`}>
                        {so.lastPost ? `${fmtDate(so.lastPost)} · ${daysSince === 0 ? "hoje" : `${daysSince}d`}` : "—"}
                      </td>
                    </tr>
                  );
                })}
            </Table>
          )}
          <p className="mt-3 text-[11px] text-zinc-500">Engajamento = interações ÷ alcance. Seguidores ganhos = diferença entre o primeiro e o último dia medido (ou soma dos novos seguidores do Instagram).</p>
        </Card>
      )}

      {tab === "trafego" && (
        <Card>
          {withAds.length === 0 ? (
            <Empty>Nenhuma conta de anúncio vinculada a cliente. Vincule em Anúncios e CQC.</Empty>
          ) : (
            <Table head={["Cliente", "Investido", "", "Impressões", "CTR", "Leads", "Conversas", "Resultados", "Custo/resultado", ""]}>
              {withAds
                .sort((a, b) => b.ads!.spend - a.ads!.spend)
                .map((c) => {
                  const a = c.ads!;
                  const p = c.adsPrev;
                  return (
                    <tr key={c.id}>
                      <td className="py-2 pr-3">
                        <Link href={`/clientes/${c.id}?tab=resultados`} className="text-zinc-100 hover:underline">{c.name}</Link>
                        {a.spend === 0 && c.services.includes("TRAFEGO") && <div className="text-[11px] text-red-300">sem gasto no período</div>}
                      </td>
                      <td className="pr-1 tabular-nums">{brl(a.spend)}</td>
                      <td className="pr-3 text-xs"><Delta cur={a.spend} prev={p?.spend ?? null} /></td>
                      <td className="pr-3 tabular-nums text-zinc-400">{num(a.impressions)}</td>
                      <td className={`pr-3 tabular-nums ${a.ctr != null && a.ctr < 0.01 ? "text-amber-300" : "text-zinc-300"}`}>{pct(a.ctr, 2)}</td>
                      <td className="pr-3 tabular-nums">{num(a.leads)}</td>
                      <td className="pr-3 tabular-nums">{num(a.conversas)}</td>
                      <td className="pr-3 tabular-nums">{num(a.results)}</td>
                      <td className="pr-1 tabular-nums">{a.cpr ? brl(a.cpr) : "—"}</td>
                      <td className="pr-3 text-xs"><Delta cur={a.cpr} prev={p?.cpr ?? null} inverse /></td>
                    </tr>
                  );
                })}
            </Table>
          )}
          <p className="mt-3 text-[11px] text-zinc-500">CTR abaixo de 1% em amarelo (referência Pant). Custo por resultado: seta verde quando caiu.</p>
        </Card>
      )}

      {tab === "posts" && (
        posts.length === 0 ? (
          <Empty>Nenhum post no período.</Empty>
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            {posts.map((p) => (
              <a key={p.id} href={p.permalink ?? "#"} target="_blank" className="group overflow-hidden rounded-xl border border-white/10 bg-[#151515] hover:border-white/30">
                <div className="aspect-[4/5] bg-white/5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.thumbnailUrl && <img src={p.thumbnailUrl} alt="" className="h-full w-full object-cover" loading="lazy" />}
                </div>
                <div className="p-2.5 text-xs">
                  <div className="flex justify-between text-zinc-400"><span className="truncate">{p.client.name}</span><span>{TYPE_LABEL[p.type] ?? p.type}</span></div>
                  <div className="mt-1 line-clamp-2 text-zinc-200">{p.caption ?? "Sem legenda"}</div>
                  <div className="mt-1.5 flex flex-wrap gap-x-2 text-zinc-400">
                    {p.reach != null && <span>👁 {num(p.reach)}</span>}
                    <span>♥ {num(p.likes)}</span>
                    <span>💬 {num(p.comments)}</span>
                    {p.saved != null && <span>🔖 {num(p.saved)}</span>}
                    {p.shares != null && <span>↗ {num(p.shares)}</span>}
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-500">{fmtDate(p.postedAt)}</div>
                </div>
              </a>
            ))}
          </div>
        )
      )}

      {tab === "conexoes" && <Conexoes clients={clients} />}
    </>
  );
}

async function Conexoes({ clients }: { clients: ClientResult[] }) {
  const ids = clients.map((c) => c.id);
  const raw = await prisma.client.findMany({ where: { id: { in: ids } }, select: { id: true, igUserId: true, tools: true } });
  const meta = !!process.env.META_ACCESS_TOKEN;
  const windsor = !!process.env.WINDSOR_API_KEY;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Card title="Meta (anúncios + Instagram)">
          <p className={`text-sm ${meta ? "text-emerald-300" : "text-amber-300"}`}>{meta ? "Token configurado." : "META_ACCESS_TOKEN não configurado na Vercel."}</p>
          <p className="mt-2 text-xs text-zinc-400">
            Grátis. Usa o usuário do sistema do Gerenciador de Negócios da BRJ com as permissões ads_read, instagram_basic, instagram_manage_insights,
            pages_show_list, pages_read_engagement e business_management. A página e o Instagram de cada cliente precisam estar atribuídos a esse usuário do sistema.
            O sistema liga cada cliente ao Instagram sozinho, pelo @.
          </p>
        </Card>
        <Card title="Windsor.ai (opcional)">
          <p className={`text-sm ${windsor ? "text-emerald-300" : "text-zinc-400"}`}>{windsor ? "Chave configurada." : "Sem chave (não é obrigatório)."}</p>
          <p className="mt-2 text-xs text-zinc-400">
            Usado para o que a Meta não entrega direto: Google Meu Negócio, GA4, TikTok. Também cobre Instagram e anúncios se não houver token da Meta.
            Fontes extras por cliente: Configurações do cliente → ferramentas do Windsor.
          </p>
        </Card>
      </div>
      <Card title="Clientes">
        <Table head={["Cliente", "Serviços", "Instagram", "Conta IG", "Contas de anúncio", "Windsor"]}>
          {clients.map((c) => {
            const r = raw.find((x) => x.id === c.id);
            const tools = ((r?.tools as { windsor?: { connector: string }[] } | null)?.windsor ?? []).map((w) => w.connector);
            return (
              <tr key={c.id}>
                <td className="py-2 pr-3 text-zinc-100">{c.name}</td>
                <td className="pr-3 text-xs text-zinc-400">{c.services.map((x) => SERVICES[x]?.short ?? x).join(" · ")}</td>
                <td className="pr-3 text-sm">
                  <span className="mr-2 text-zinc-300">{c.instagram ?? <span className="text-amber-300">sem @</span>}</span>
                  <InstagramLink clientId={c.id} instagram={c.instagram} igUserId={r?.igUserId ?? null} />
                </td>
                <td className="pr-3 text-xs">{c.igLinked ? <span className="text-emerald-300">ligada</span> : <span className="text-zinc-500">{c.instagram ? "aguardando o sync" : "—"}</span>}</td>
                <td className="pr-3 text-xs">{c.adAccounts ? <span className="text-emerald-300">{c.adAccounts}</span> : c.services.includes("TRAFEGO") ? <span className="text-amber-300">nenhuma</span> : "—"}</td>
                <td className="pr-3 text-xs text-zinc-400">{tools.join(", ") || "—"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
