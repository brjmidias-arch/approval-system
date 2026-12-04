import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { teamLoad } from "@/lib/os/insights";
import { addDays, dayUTC, hours, startOfMonthUTC, todayKey } from "@/lib/os/format";
import { TASK_TYPES } from "@/lib/os/constants";
import { Avatar, Badge, Card, Empty, PageHeader, Progress, Table } from "@/components/os/ui";

const LEVEL = {
  livre: { tone: "sky", text: "com espaço" },
  ok: { tone: "emerald", text: "equilibrado" },
  cheio: { tone: "amber", text: "no limite" },
  sobrecarregado: { tone: "red", text: "sobrecarregado" },
} as const;

/** Semanas do mês (segunda a domingo) para o placar semanal. */
function weeksOfMonth(): { start: Date; end: Date; label: string }[] {
  const first = startOfMonthUTC();
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const out = [];
  let s = addDays(first, -((first.getUTCDay() + 6) % 7));
  while (s < next) {
    const e = addDays(s, 7);
    const s0 = s < first ? first : s;
    const e0 = e > next ? next : e;
    const dd = (d: Date) => String(d.getUTCDate()).padStart(2, "0");
    out.push({ start: s0, end: e0, label: `${dd(s0)}–${dd(addDays(e0, -1))}` });
    s = e;
  }
  return out;
}

export default async function EquipePage() {
  const today = dayUTC(todayKey());
  const monthStart = startOfMonthUTC();
  const [load, doneMonth] = await Promise.all([
    teamLoad(),
    prisma.task.findMany({
      where: { completedAt: { gte: monthStart }, completedById: { not: null }, subtasks: { none: {} } },
      select: { completedById: true, completedAt: true, type: true },
    }),
  ]);
  const weeks = weeksOfMonth();
  const types = Array.from(new Set(doneMonth.map((t) => t.type))).sort();

  return (
    <>
      <PageHeader title="Equipe" subtitle="Carga de trabalho dos próximos 7 dias contra a capacidade semanal de cada pessoa, entregas e metas do mês." />

      {load.length === 0 ? (
        <Empty>Cadastre a equipe em Configurações → Equipe.</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 mb-6">
          {load.map((m) => (
            <Card key={m.id}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Avatar name={m.name} color={m.color} size={32} />
                  <div>
                    <div className="font-medium text-white">{m.name}</div>
                    <div className="text-xs text-zinc-500">{m.role}</div>
                  </div>
                </div>
                <Badge tone={LEVEL[m.level].tone}>{LEVEL[m.level].text}</Badge>
              </div>
              <div className="mt-4 flex justify-between text-xs text-zinc-400">
                <span>Planejado 7 dias</span>
                <span className="tabular-nums">{hours(m.plannedMin)} de {hours(m.capacityMin)} ({Math.round(m.load * 100)}%)</span>
              </div>
              <div className="mt-1"><Progress value={m.load} /></div>
              <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                <Mini label="abertas" value={m.open} />
                <Mini label="fazendo" value={m.doing} />
                <Mini label="atrasadas" value={m.overdue} bad={m.overdue > 0} />
                <Mini label="feitas sem." value={m.doneWeek} />
              </div>
              {m.goals.length > 0 && (
                <div className="mt-4 space-y-2">
                  {m.goals.map((g) => (
                    <div key={g.type}>
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-400">{TASK_TYPES[g.type]?.icon} Meta de {TASK_TYPES[g.type]?.label.toLowerCase()}</span>
                        <span className="tabular-nums text-zinc-300">{g.done}/{g.target} · faltam {Math.max(0, g.target - g.done)}</span>
                      </div>
                      <Progress value={g.done / g.target} tone="bg-violet-400" />
                    </div>
                  ))}
                </div>
              )}
              <Link href={`/esteira?pessoa=${m.id}`} className="mt-4 block text-xs text-violet-300 hover:underline">Ver tarefas →</Link>
            </Card>
          ))}
        </div>
      )}

      <Card title="Entregas do mês por pessoa e tipo">
        {doneMonth.length === 0 ? (
          <Empty>Nenhuma entrega concluída neste mês ainda.</Empty>
        ) : (
          <Table head={["Pessoa", ...types.map((t) => `${TASK_TYPES[t]?.icon ?? ""} ${TASK_TYPES[t]?.label ?? t}`), "Total", ...weeks.map((w) => `Sem. ${w.label}`)]}>
            {load.map((m) => {
              const mine = doneMonth.filter((t) => t.completedById === m.id);
              const goalTotal = m.goals.reduce((s, g) => s + g.target, 0);
              return (
                <tr key={m.id}>
                  <td className="py-2 pr-3 text-zinc-200">{m.name}</td>
                  {types.map((t) => <td key={t} className="pr-3 tabular-nums text-zinc-300">{mine.filter((x) => x.type === t).length || "—"}</td>)}
                  <td className="pr-3 tabular-nums font-medium text-white">{mine.length}</td>
                  {weeks.map((w) => {
                    const n = mine.filter((x) => x.completedAt! >= w.start && x.completedAt! < w.end).length;
                    const target = goalTotal ? Math.round(goalTotal / weeks.length) : 0;
                    const future = w.start > today;
                    return (
                      <td key={w.label} className={`pr-3 tabular-nums ${future ? "text-zinc-600" : target && n < target ? "text-red-300" : target ? "text-emerald-300" : "text-zinc-300"}`}>
                        {future ? "·" : n}
                        {target && !future ? <span className="text-zinc-600">/{target}</span> : null}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </Table>
        )}
        <p className="mt-3 text-xs text-zinc-500">Regra de atribuição: a entrega conta para quem era o responsável no momento da conclusão, mesmo que o card mude de dono depois.</p>
      </Card>
    </>
  );
}

function Mini({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <div className="rounded-lg bg-white/[0.03] py-2">
      <div className={`text-lg font-semibold tabular-nums ${bad ? "text-red-300" : "text-white"}`}>{value}</div>
      <div className="text-[10px] text-zinc-500">{label}</div>
    </div>
  );
}
