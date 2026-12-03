import { prisma } from "@/lib/prisma";
import { PROCESSOS } from "@/lib/os/processos";
import { Badge, Card, PageHeader } from "@/components/os/ui";
import { hours } from "@/lib/os/format";

export default async function ProcessosPage({ searchParams }: { searchParams: { p?: string } }) {
  const [assign, members] = await Promise.all([prisma.functionAssignment.findMany(), prisma.teamMember.findMany({ select: { id: true, name: true, nickname: true } })]);
  const who = (funcao: string) => {
    const a = assign.find((x) => x.funcao === funcao);
    const m = members.find((x) => x.id === a?.teamMemberId);
    return m ? m.nickname || m.name : null;
  };
  const areas = Array.from(new Set(PROCESSOS.map((p) => p.area)));
  return (
    <>
      <PageHeader
        title="Manual de Processos"
        subtitle="Os 24 processos da BRJ, passo a passo. É daqui que saem as tarefas de onboarding e as recorrentes da esteira. Responsáveis por função em Configurações."
      />
      <div className="space-y-6">
        {areas.map((area) => (
          <section key={area}>
            <h2 className="text-sm font-medium text-zinc-400 mb-2">{area}</h2>
            <div className="space-y-2">
              {PROCESSOS.filter((p) => p.area === area).map((p) => (
                <details key={p.id} open={searchParams.p === p.id} className="group rounded-xl border border-white/10 bg-[#151515]">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3">
                    <Badge tone="violet">{p.id}</Badge>
                    <span className="font-medium text-white">{p.nome}</span>
                    <span className="text-xs text-zinc-500">{p.etapas.length} etapas · {hours(p.etapas.reduce((s, e) => s + e.min, 0))} por execução</span>
                    <span className="ml-auto text-xs text-zinc-400">dono: {p.dono}{who(p.dono) ? ` (${who(p.dono)})` : ""}</span>
                  </summary>
                  <div className="border-t border-white/10 px-4 py-3">
                    <p className="text-sm text-zinc-300">{p.objetivo}</p>
                    <p className="text-xs text-zinc-500 mt-1">Quando começa: {p.gatilho}</p>
                    <ol className="mt-3 space-y-3">
                      {p.etapas.map((e) => (
                        <li key={e.n} className="grid gap-1 md:grid-cols-[28px_1fr_200px] text-sm">
                          <span className="text-zinc-500 tabular-nums">{e.n}.</span>
                          <div>
                            <div className="text-zinc-100">{e.etapa}</div>
                            {e.como && <div className="text-xs text-zinc-400">{e.como}</div>}
                            {e.pronto && <div className="text-xs text-emerald-300/80">Pronto quando: {e.pronto}</div>}
                            {e.atencao && <div className="text-xs text-amber-300/80">Atenção: {e.atencao}</div>}
                          </div>
                          <div className="text-xs text-zinc-500 md:text-right">
                            {e.funcao}{who(e.funcao) ? ` · ${who(e.funcao)}` : ""}
                            <br />
                            {e.min ? `${e.min} min` : ""}{e.sla ? ` · ${e.sla}` : ""}
                            {e.ferramenta && <><br />{e.ferramenta}</>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
      <Card className="mt-6">
        <p className="text-xs text-zinc-500">Fonte: planilha MANUAL DE PROCESSOS · BRJ MÍDIAS (Drive). Para mudar um processo, edite o arquivo src/lib/os/processos.ts ou peça ao Claude para atualizar a partir da planilha.</p>
      </Card>
    </>
  );
}
