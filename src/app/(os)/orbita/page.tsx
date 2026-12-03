import Link from "next/link";
import { clientCards } from "@/lib/os/insights";
import { brl, num } from "@/lib/os/format";
import { SERVICES } from "@/lib/os/constants";
import { Card, Delta, HealthBadge, PageHeader, Table } from "@/components/os/ui";
import Orbit from "@/components/os/Orbit";

export default async function OrbitaPage() {
  const cards = await clientCards();
  const orbit = cards.map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code,
    status: c.status,
    services: c.services,
    mrr: c.mrr,
    score: c.health.score,
    level: c.health.level,
    flags: c.health.flags.map((f) => f.text),
    spend7: c.ads7 ? c.ads7.spend : null,
    results7: c.ads7 ? c.ads7.results : null,
    openTasks: c.openTasks,
  }));

  return (
    <>
      <PageHeader
        title="Órbita de clientes"
        subtitle="Todos os clientes girando em volta da BRJ: anel = momento do cliente, cor = saúde, tamanho = mensalidade, satélites = serviços."
        actions={<Link href="/clientes/novo" className="os-btn">+ Cliente novo</Link>}
      />
      <div className="grid gap-4 2xl:grid-cols-[1fr_520px]">
        <Card>
          <Orbit clients={orbit} />
        </Card>
        <Card title="Resultados da semana por cliente">
          <Table head={["Cliente", "Saúde", "Anúncios 7d", "Result.", "Custo/result.", "vs sem. ant."]}>
            {cards
              .sort((a, b) => a.health.score - b.health.score)
              .map((c) => (
                <tr key={c.id}>
                  <td className="py-2 pr-3">
                    <Link href={`/clientes/${c.id}`} className="text-zinc-200 hover:text-white">{c.name}</Link>
                    <div className="text-[11px] text-zinc-500">{c.services.map((s) => SERVICES[s]?.short ?? s).join(" · ") || "—"}</div>
                  </td>
                  <td className="pr-3"><HealthBadge score={c.health.score} level={c.health.level} /></td>
                  <td className="pr-3 tabular-nums text-zinc-300">{c.ads7 ? brl(c.ads7.spend) : "—"}</td>
                  <td className="pr-3 tabular-nums text-zinc-300">{c.ads7 ? num(c.ads7.results) : "—"}</td>
                  <td className="pr-3 tabular-nums text-zinc-300">{c.ads7?.cpr ? brl(c.ads7.cpr) : "—"}</td>
                  <td className="text-xs"><Delta cur={c.ads7?.cpr ?? null} prev={c.adsPrev7?.cpr ?? null} inverse /></td>
                </tr>
              ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
