import { prisma } from "@/lib/prisma";
import { slaOffsetDays } from "./processos";
import { onboardingProcesses, START_OFFSET } from "./onboardingPreview";
import { SERVICES, typeFromFuncao } from "./constants";
import { addDays, fmtDate } from "./format";

/** Mapa função → pessoa (tabela FunctionAssignment). */
export async function functionMap(): Promise<Record<string, string | null>> {
  const rows = await prisma.functionAssignment.findMany();
  return Object.fromEntries(rows.map((r) => [r.funcao, r.teamMemberId]));
}

/**
 * Onboarding de cliente novo: cria uma tarefa-mãe por processo (com subtarefas = etapas do manual,
 * responsável pela função, prazo pelo SLA), marca o cliente como ONBOARDING e escreve a linha do tempo.
 */
export async function generateOnboarding(opts: {
  clientId: string;
  startDate: Date;
  services: string[];
  createdBy: string;
}): Promise<{ tasks: number }> {
  const { clientId, startDate, services, createdBy } = opts;
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId } });
  const fmap = await functionMap();
  let count = 0;
  let lastDue = startDate;

  for (const proc of onboardingProcesses(services)) {
    const procStart = addDays(startDate, START_OFFSET[proc.id] ?? 2);
    let cursor = procStart;
    const steps = proc.etapas.map((e) => {
      const off = slaOffsetDays(e.sla);
      // SLA "D3" no manual é relativo ao início do processo; sem SLA, segue na sequência.
      const due = off != null ? addDays(procStart, off) : addDays(cursor, Math.max(0, Math.ceil(e.min / 240) - 1));
      if (due > cursor) cursor = due;
      return { e, due };
    });
    const parentDue = steps.reduce((m, s) => (s.due > m ? s.due : m), procStart);
    if (parentDue > lastDue) lastDue = parentDue;

    const recurKey = `ONB:${proc.id}:${clientId}`;
    const exists = await prisma.task.findUnique({ where: { recurKey } });
    if (exists) continue;

    const parent = await prisma.task.create({
      data: {
        title: proc.nome,
        description: `${proc.objetivo}\n\nGatilho: ${proc.gatilho}`,
        clientId,
        assigneeId: fmap[proc.dono] ?? null,
        type: typeFromFuncao(proc.dono, proc.id),
        status: "A_FAZER",
        priority: proc.id === "P04" ? "ALTA" : "NORMAL",
        startDate: procStart,
        dueDate: parentDue,
        estimateMin: proc.etapas.reduce((s, e) => s + e.min, 0),
        processId: proc.id,
        source: "ONBOARDING",
        recurKey,
        createdBy,
      },
    });
    count++;
    for (const { e, due } of steps) {
      const isClient = e.funcao === "Cliente";
      await prisma.task.create({
        data: {
          title: isClient ? `Aguardando cliente: ${e.etapa}` : e.etapa,
          description: [e.como, e.ferramenta && `Ferramenta: ${e.ferramenta}`, e.pronto && `Pronto quando: ${e.pronto}`, e.atencao && `Atenção: ${e.atencao}`]
            .filter(Boolean)
            .join("\n"),
          clientId,
          assigneeId: isClient ? null : fmap[e.funcao] ?? fmap[proc.dono] ?? null,
          type: typeFromFuncao(e.funcao, proc.id),
          status: "A_FAZER",
          dueDate: due,
          estimateMin: e.min || null,
          processId: proc.id,
          stepNumber: e.n,
          parentId: parent.id,
          order: e.n,
          source: "ONBOARDING",
          createdBy,
        },
      });
      count++;
    }
  }

  await prisma.client.update({ where: { id: clientId }, data: { status: "ONBOARDING", services, startedAt: startDate } });
  await prisma.clientEvent.createMany({
    data: [
      {
        clientId,
        date: startDate,
        type: "CONTRATO",
        title: "Contrato assinado",
        description: services.map((s) => SERVICES[s]?.label ?? s).join(" · "),
        source: "SYSTEM",
        createdBy,
      },
      {
        clientId,
        date: startDate,
        type: "ONBOARDING",
        title: "Onboarding iniciado",
        description: `${count} tarefas criadas na esteira a partir do Manual de Processos. Previsão de conclusão: ${fmtDate(lastDue)}.`,
        source: "SYSTEM",
        createdBy,
      },
    ],
  });
  return { tasks: count };
}

/** Quando todas as tarefas de onboarding terminam, o cliente vira ATIVO e ganha um marco na linha do tempo. */
export async function checkOnboardingDone(clientId: string): Promise<boolean> {
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client || client.status !== "ONBOARDING") return false;
  const open = await prisma.task.count({
    where: { clientId, source: "ONBOARDING", parentId: null, status: { not: "CONCLUIDO" } },
  });
  if (open > 0) return false;
  await prisma.client.update({ where: { id: clientId }, data: { status: "ATIVO" } });
  await prisma.clientEvent.upsert({
    where: { dedupeKey: `onb-done:${clientId}` },
    create: {
      clientId,
      type: "MARCO",
      title: "Onboarding concluído — cliente em produção",
      source: "SYSTEM",
      dedupeKey: `onb-done:${clientId}`,
    },
    update: {},
  });
  return true;
}
