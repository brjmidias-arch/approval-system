import { Suspense } from "react";
import { requireUser } from "@/lib/os/session";
import { lookups } from "@/lib/os/data";
import { loadTasks } from "@/lib/os/tasks";
import { addDays, dayUTC, todayKey } from "@/lib/os/format";
import { PageHeader } from "@/components/os/ui";
import TaskBoard from "@/components/os/TaskBoard";

export default async function EsteiraPage() {
  const user = await requireUser();
  const since = addDays(dayUTC(todayKey()), -14);
  const [{ members, clients }, tasks] = await Promise.all([
    lookups(),
    loadTasks({
      OR: [{ status: { not: "CONCLUIDO" } }, { completedAt: { gte: since } }],
    }),
  ]);
  return (
    <>
      <PageHeader
        title="Esteira de produção"
        subtitle="Todas as tarefas da agência num lugar só. Arraste entre colunas; ao concluir, a entrega conta para quem estava responsável."
      />
      <Suspense>
        <TaskBoard
          tasks={tasks}
          members={members.map((m) => ({ id: m.id, name: m.name, color: m.color }))}
          clients={clients.map((c) => ({ id: c.id, name: c.name }))}
          defaultView={user.role === "ADMIN" ? "kanban" : "lista"}
          initialMember={user.role === "ADMIN" ? undefined : user.teamMemberId ?? undefined}
        />
      </Suspense>
    </>
  );
}
