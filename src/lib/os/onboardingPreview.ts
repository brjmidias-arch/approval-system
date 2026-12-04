// Plano de onboarding (puro, sem banco): usado no servidor e na prévia do formulário.
import { PROCESSO_BY_ID, type Processo } from "./processos";

// Processos extras que não estão no manual (produtos da BRJ).
export const EXTRA: Record<string, Processo> = {
  CQC: {
    id: "CQC",
    area: "Tráfego",
    nome: "Implantação do CQC (trackeamento)",
    objetivo: "Eventos do cliente chegando no conjunto de dados do Meta com boa qualidade",
    gatilho: "Cliente novo com CQC",
    dono: "Gestor(a) de Tráfego",
    base: "",
    etapas: [
      ["Criar/identificar o conjunto de dados", "Gerenciador de Eventos: criar o conjunto de dados do cliente e anotar o ID no sistema (Config do cliente).", 20, "D1"],
      ["Instalar pixel e API de Conversões", "Instalar no site/LP e configurar a API de Conversões (servidor).", 60, "D3"],
      ["Configurar eventos", "Lead, Contact, Schedule, Purchase conforme o funil do cliente.", 40, "D4"],
      ["Testar eventos", "Ferramenta de teste de eventos: confirmar recebimento e deduplicação.", 20, "D5"],
      ["Checar qualidade de correspondência", "Meta: qualidade ≥ 6,0. Ajustar parâmetros se estiver baixa.", 15, "D7"],
    ].map(([etapa, como, min, sla], i) => ({
      n: i + 1, etapa: String(etapa), como: String(como), funcao: "Gestor(a) de Tráfego", min: Number(min), sla: String(sla),
      ferramenta: "Gerenciador de Eventos", entrada: "", saida: "", pronto: "", atencao: "",
    })),
  },
  SOFIA: {
    id: "SOFIA",
    area: "Produtos",
    nome: "Implantação da SOFIA (IA + CRM)",
    objetivo: "IA atendendo os leads do cliente no WhatsApp com CRM configurado",
    gatilho: "Cliente novo com SOFIA",
    dono: "Direção",
    base: "",
    etapas: [
      ["Coletar base de conhecimento", "Serviços, preços, horários, objeções e perguntas frequentes do cliente.", 40, "D2"],
      ["Conectar o número de WhatsApp", "Conectar o número do cliente na API e testar envio/recebimento.", 30, "D3"],
      ["Configurar prompt e fluxo", "Qualificação, agendamento e passagem para humano.", 90, "D5"],
      ["Treinar a equipe do cliente no CRM", "Mostrar o painel, etapas e como assumir a conversa.", 45, "D7"],
      ["Acompanhar a primeira semana", "Revisar conversas e ajustar respostas.", 30, "D14"],
    ].map(([etapa, como, min, sla], i) => ({
      n: i + 1, etapa: String(etapa), como: String(como), funcao: "Direção", min: Number(min), sla: String(sla),
      ferramenta: "SOFIA", entrada: "", saida: "", pronto: "", atencao: "",
    })),
  },
};

// Em que dia (após o contrato) cada processo de implantação começa.
export const START_OFFSET: Record<string, number> = { P04: 0, CS01: 0, P05: 2, P16: 2, P14: 3, P18: 3, CQC: 1, SOFIA: 1, P24: 7 };

/** Processos de implantação para os serviços contratados. */
export function onboardingProcesses(services: string[]): Processo[] {
  const ids = ["P04", "CS01"];
  if (services.includes("POSICIONAMENTO")) ids.push("P05");
  if (services.includes("SOCIAL_MEDIA")) ids.push("P24");
  if (services.includes("GMN")) ids.push("P16");
  if (services.includes("TRAFEGO")) ids.push("P14");
  if (services.includes("LANDING_PAGE")) ids.push("P18");
  const out = ids.map((id) => PROCESSO_BY_ID[id]).filter(Boolean);
  if (services.includes("CQC")) out.push(EXTRA.CQC);
  if (services.includes("SOFIA")) out.push(EXTRA.SOFIA);
  return out;
}


export function onboardingPreview(services: string[]) {
  const processes = onboardingProcesses(services).map((p) => ({ id: p.id, nome: p.nome, etapas: p.etapas.length, min: p.etapas.reduce((s, e) => s + e.min, 0) }));
  return {
    processes,
    tasks: processes.reduce((s, p) => s + p.etapas + 1, 0),
    minutes: processes.reduce((s, p) => s + p.min, 0),
  };
}
