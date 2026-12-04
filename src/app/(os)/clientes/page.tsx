import Link from "next/link";
import { clientCards } from "@/lib/os/insights";
import { requireUser } from "@/lib/os/session";
import { brl, fmtDate } from "@/lib/os/format";
import { CLIENT_STATUS, SERVICES } from "@/lib/os/constants";
import { Badge, Card, HealthBadge, PageHeader, Table } from "@/components/os/ui";

export default async function ClientesPage({ searchParams }: { searchParams: { todos?: string } }) {
  const user = await requireUser();
  const all = !!searchParams.todos;
  const cards = await clientCards({ includeInactive: all });
  const order = { ONBOARDING: 0, ATIVO: 1, PAUSADO: 2, ENCERRADO: 3 } as Record<string, number>;
  cards.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle={`${cards.length} clientes ${all ? "(incluindo encerrados)" : "ativos, em onboarding ou pausados"}`}
        actions={
          <>
            <Link href={all ? "/clientes" : "/clientes?todos=1"} className="os-btn-ghost">{all ? "Só ativos" : "Ver encerrados"}</Link>
            <Link href="/clientes/novo" className="os-btn">+ Cliente novo (onboarding)</Link>
          </>
        }
      />
      <Card>
        <Table head={["Cliente", "Status", "Serviços", "Responsável", "Saúde", "Tarefas", "Posts 7d", ...(user.role === "ADMIN" ? ["Mensalidade", "Fim do contrato"] : [])]}>
          {cards.map((c) => (
            <tr key={c.id} className="hover:bg-white/[0.02]">
              <td className="py-2.5 pr-3">
                <Link href={`/clientes/${c.id}`} className="font-medium text-white hover:underline">{c.name}</Link>
                {c.code && <span className="ml-2 text-xs text-zinc-500">{c.code}</span>}
              </td>
              <td className="pr-3"><Badge tone={CLIENT_STATUS[c.status]?.color}>{CLIENT_STATUS[c.status]?.label ?? c.status}</Badge></td>
              <td className="pr-3 text-xs text-zinc-400">{c.services.map((s) => SERVICES[s]?.short ?? s).join(" · ") || "—"}</td>
              <td className="pr-3 text-zinc-300">{c.ownerName ?? "—"}</td>
              <td className="pr-3" title={c.health.flags.map((f) => f.text).join("\n")}><HealthBadge score={c.health.score} level={c.health.level} /></td>
              <td className="pr-3 tabular-nums text-zinc-300">
                {c.openTasks}
                {c.overdueTasks > 0 && <span className="text-red-300"> ({c.overdueTasks} atras.)</span>}
              </td>
              <td className="pr-3 tabular-nums text-zinc-300">{c.services.includes("SOCIAL_MEDIA") ? c.nextWeekPosts : "—"}</td>
              {user.role === "ADMIN" && (
                <>
                  <td className="pr-3 tabular-nums text-zinc-300">{c.mrr ? brl(c.mrr) : "—"}</td>
                  <td className="text-zinc-300">{c.contractEnd ? fmtDate(c.contractEnd, true) : "—"}</td>
                </>
              )}
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
