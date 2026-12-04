import { prisma } from "@/lib/prisma";
import { PROCESSOS } from "@/lib/os/processos";
import { Badge, Card, PageHeader, Tabs } from "@/components/os/ui";
import Link from "next/link";
import { ARSENAL_MODULES, BENCHMARKS, CHURN_SIGNALS, CS_JOURNEY, HEALTH_CLASS, HEALTH_DIMS, PANT_PIPELINE } from "@/lib/os/pant";
import { getChecklists } from "@/lib/os/pantData";
import { Checklist } from "@/components/os/CsForms";
import { hours } from "@/lib/os/format";

export default async function ProcessosPage({ searchParams }: { searchParams: { p?: string; tab?: string } }) {
  const tab = searchParams.tab ?? "manual";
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
        subtitle={`Os ${PROCESSOS.length} processos da BRJ (manual + metodologia Pant), passo a passo. É daqui que saem as tarefas de onboarding e as recorrentes da esteira. Responsáveis por função em Configurações.`}
      />
      <Tabs items={[{ key: "manual", label: "Manual BRJ + Pant" }, { key: "arsenal", label: "Arsenal Pant" }]} active={tab} base="/processos" />
      {tab === "arsenal" ? <Arsenal /> : (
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
      )}
      <Card className="mt-6">
        <p className="text-xs text-zinc-500">Fontes: planilha MANUAL DE PROCESSOS · BRJ MÍDIAS (Drive) e ARSENAL DE PROCESSOS PANT (Notion), processos CS01 a FIN01. Para mudar um processo, edite o arquivo src/lib/os/processos.ts ou peça ao Claude para atualizar a partir da planilha.</p>
      </Card>
    </>
  );
}

async function Arsenal() {
  const done = await getChecklists(ARSENAL_MODULES.map((m) => `arsenal:${m.key}`));
  return (
    <div className="space-y-6">
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ARSENAL_MODULES.map((m) => {
          const d = done[`arsenal:${m.key}`] ?? [];
          return (
            <Card key={m.key} title={<span className="flex items-center gap-2">{m.title}<span className="text-xs font-normal text-zinc-500">{d.length}/{m.checklist.length} implantado</span></span>}>
              <p className="mb-3 text-xs text-zinc-400">{m.summary}</p>
              <Checklist storeKey={`arsenal:${m.key}`} items={m.checklist} done={d} />
            </Card>
          );
        })}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Health score">
          <ul className="space-y-1.5 text-sm">{HEALTH_DIMS.map((d) => <li key={d.key}><span className="text-zinc-200">{d.label}</span> <span className="text-xs text-zinc-500">{d.hint}</span></li>)}</ul>
          <p className="mt-3 text-xs text-zinc-400">{Object.values(HEALTH_CLASS).map((c) => `${c.label}: ${c.action}`).join(" ")}</p>
          <Link href="/cs" className="mt-3 inline-block text-xs text-violet-300 hover:underline">Abrir Sucesso do cliente →</Link>
        </Card>
        <Card title="Sinais de churn">
          <ul className="space-y-1 text-sm text-zinc-300">{CHURN_SIGNALS.map((c) => <li key={c.key}>• {c.label}{c.grave ? <span className="text-red-300"> (grave)</span> : ""}</li>)}</ul>
          <p className="mt-3 text-xs text-zinc-500">1 sinal = no mínimo amarelo. 2 sinais ou 1 grave = vermelho e intervenção em 24 a 48h (tarefa criada sozinha no sync).</p>
        </Card>
        <Card title="Jornada, pipeline e referências">
          <div className="text-xs text-zinc-500">Jornada</div>
          <div className="text-sm text-zinc-300">{CS_JOURNEY.map((j) => j.label).join(" → ")}</div>
          <div className="mt-3 text-xs text-zinc-500">Pipeline comercial</div>
          <div className="text-sm text-zinc-300">{PANT_PIPELINE.map((s) => s.label).join(" → ")}</div>
          <div className="mt-3 text-xs text-zinc-500">Referências</div>
          <ul className="text-sm text-zinc-300">{BENCHMARKS.map((b) => <li key={b.key}>{b.label}: {b.ref}</li>)}</ul>
        </Card>
      </div>
    </div>
  );
}
