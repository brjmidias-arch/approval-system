import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/os/session";
import { FUNCOES } from "@/lib/os/processos";
import { fmtDateTime } from "@/lib/os/format";
import { Badge, Card, PageHeader, Table, Tabs } from "@/components/os/ui";
import { FunctionMap, MemberCard } from "@/components/os/TeamConfig";
import SyncButton from "@/components/os/SyncButton";
import { lastSync } from "@/lib/os/data";

export default async function ConfigPage({ searchParams }: { searchParams: { tab?: string } }) {
  await requireUser("ADMIN");
  const tab = searchParams.tab ?? "equipe";
  return (
    <>
      <PageHeader title="Configurações" />
      <Tabs
        items={[
          { key: "equipe", label: "Equipe e logins" },
          { key: "funcoes", label: "Funções → pessoas" },
          { key: "integracoes", label: "Integrações e atualização" },
        ]}
        active={tab}
        base="/config"
      />
      {tab === "equipe" && <Equipe />}
      {tab === "funcoes" && <Funcoes />}
      {tab === "integracoes" && <Integracoes />}
    </>
  );
}

async function Equipe() {
  const members = await prisma.teamMember.findMany({ include: { user: true, goals: true }, orderBy: [{ active: "desc" }, { name: "asc" }] });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {members.map((m) => (
        <MemberCard
          key={m.id}
          m={{
            id: m.id, name: m.name, nickname: m.nickname, email: m.email, role: m.role, weeklyCapacityHours: m.weeklyCapacityHours,
            color: m.color, active: m.active, monthlyCost: m.monthlyCost != null ? Number(m.monthlyCost) : null, asanaGid: m.asanaGid,
            login: m.user ? { email: m.user.email, role: m.user.role } : null,
            goals: m.goals.map((g) => ({ type: g.type, monthlyTarget: g.monthlyTarget })),
          }}
        />
      ))}
      <div>
        <h3 className="text-sm text-zinc-400 mb-2">Adicionar pessoa</h3>
        <MemberCard />
      </div>
    </div>
  );
}

async function Funcoes() {
  const [assign, members] = await Promise.all([
    prisma.functionAssignment.findMany(),
    prisma.teamMember.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <Card title="Quem responde por cada função do Manual de Processos">
      <p className="text-xs text-zinc-500 mb-3">As tarefas de onboarding e as recorrentes caem automaticamente na pessoa da função. Mudou alguém de função? Troque aqui e as próximas tarefas já vão para a pessoa nova.</p>
      <FunctionMap
        funcoes={Array.from(new Set([...FUNCOES, "Direção"]))}
        assign={Object.fromEntries(assign.map((a) => [a.funcao, a.teamMemberId]))}
        members={members.map((m) => ({ id: m.id, name: m.nickname || m.name }))}
      />
    </Card>
  );
}

async function Integracoes() {
  const [runs, last] = await Promise.all([prisma.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 15 }), lastSync()]);
  const env = [
    { k: "META_ACCESS_TOKEN", label: "Meta Ads + CQC (Graph API, token de usuário do sistema)", ok: !!process.env.META_ACCESS_TOKEN },
    { k: "WINDSOR_API_KEY", label: "Windsor.ai (Instagram, GMN, GA4 e plano B do Meta)", ok: !!process.env.WINDSOR_API_KEY },
    { k: "CRON_SECRET", label: "Agendamento da Vercel (8h e 18h)", ok: !!process.env.CRON_SECRET },
    { k: "SYNC_SECRET", label: "Agendamento do Claude (/api/sync?key=…)", ok: !!process.env.SYNC_SECRET },
    { k: "OS_TELEGRAM_CHAT_ID", label: "Resumo das 8h no Telegram", ok: !!process.env.OS_TELEGRAM_CHAT_ID },
    { k: "ROTEIRIZACAO_SUPABASE_URL", label: "BRJ Operacional (roteiros)", ok: !!process.env.ROTEIRIZACAO_SUPABASE_URL },
  ];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card title="Integrações">
        <ul className="space-y-2 text-sm">
          {env.map((e) => (
            <li key={e.k} className="flex items-center justify-between gap-3">
              <span className="text-zinc-300">{e.label}<span className="block text-[11px] text-zinc-600">{e.k}</span></span>
              <Badge tone={e.ok ? "emerald" : "amber"}>{e.ok ? "configurado" : "falta configurar"}</Badge>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Atualizações automáticas" action={<SyncButton last={last} />}>
        <Table head={["Início", "Origem", "Status", "Detalhe"]}>
          {runs.map((r) => {
            const d = (r.detail ?? {}) as Record<string, { ok: boolean; error?: string; info?: { errors?: string[] } }>;
            const errs = Object.entries(d).flatMap(([k, v]) => [...(v.error ? [`${k}: ${v.error}`] : []), ...((v.info?.errors ?? []).map((e) => `${k}: ${e}`))]);
            return (
              <tr key={r.id}>
                <td className="py-1.5 pr-3 text-zinc-400">{fmtDateTime(r.startedAt)}</td>
                <td className="pr-3 text-zinc-400">{r.trigger.toLowerCase()}</td>
                <td className="pr-3"><Badge tone={r.status === "OK" ? "emerald" : r.status === "PARCIAL" ? "amber" : r.status === "ERRO" ? "red" : "sky"}>{r.status.toLowerCase()}</Badge></td>
                <td className="text-xs text-zinc-500">{errs.slice(0, 3).join(" · ") || "—"}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </div>
  );
}
