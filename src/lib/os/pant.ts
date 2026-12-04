// Metodologia Pant (Arsenal de Processos Pant, Notion) adaptada para a BRJ Mídias.
// Fonte única para: health score, sucesso do cliente (CS), comercial (CRM e KPIs), PantFinance e a aba Arsenal Pant.
import type { Processo } from "./processos";

// ------------------------------------------------------------------ Health Score Pant

export const HEALTH_DIMS = [
  { key: "engajamento", label: "Engajamento", hint: "Responde rápido, participa do check-in, manda material, aprova no prazo." },
  { key: "adocao", label: "Adoção", hint: "Usa o que a BRJ entrega: aprova conteúdo, posts saem, segue o plano." },
  { key: "resultado", label: "Resultado / progresso", hint: "Números andando: leads, custo por resultado, metas do cliente." },
  { key: "valor", label: "Percepção de valor", hint: "O cliente enxerga valor no que paga (check-in semanal)." },
  { key: "expectativa", label: "Alinhamento de expectativa", hint: "O que ele espera bate com o que foi vendido e com o prazo." },
  { key: "financeiro", label: "Risco financeiro", hint: "Paga em dia, contrato longe do fim ou já renovado. 10 = sem risco." },
  { key: "entrega", label: "Entrega BRJ", hint: "Lado da agência: tarefas em dia, semana seguinte pronta até quinta, roteiros no prazo." },
] as const;
export type HealthDim = (typeof HEALTH_DIMS)[number]["key"];

export const HEALTH_CLASS = {
  VERDE: { label: "Verde", color: "emerald", min: 70, action: "Manter o ritmo e buscar expansão (upsell, indicação, depoimento)." },
  AMARELO: { label: "Amarelo", color: "amber", min: 50, action: "Atenção: falar com o cliente nesta semana, ajustar rota e registrar o combinado." },
  VERMELHO: { label: "Vermelho", color: "red", min: 0, action: "Intervenção em 24 a 48h: call com o responsável, plano de recuperação com data e dono." },
} as const;
export type HealthClass = keyof typeof HEALTH_CLASS;

export function classify(score: number): HealthClass {
  return score >= HEALTH_CLASS.VERDE.min ? "VERDE" : score >= HEALTH_CLASS.AMARELO.min ? "AMARELO" : "VERMELHO";
}

/** Sinais de churn da Pant. Um sinal leva o cliente no mínimo para amarelo; dois ou um "grave" levam para vermelho. */
export const CHURN_SIGNALS: { key: string; label: string; grave?: boolean }[] = [
  { key: "DEMORA_RESPONDER", label: "Demora para responder" },
  { key: "PAROU_MATERIAL", label: "Parou de mandar material ou de aprovar" },
  { key: "RECLAMA_PRECO", label: "Reclama de preço" },
  { key: "NAO_VE_RESULTADO", label: "Diz que não vê resultado", grave: true },
  { key: "COMPARA_CONCORRENTE", label: "Compara com concorrente ou outra agência" },
  { key: "MUDOU_TOM", label: "Mudou o tom (mais seco, formal)" },
  { key: "SUMIU_CHECKIN", label: "Sumiu do check-in" },
  { key: "VAMOS_PAUSAR", label: "Falou em pausar", grave: true },
  { key: "MES_QUE_VEM", label: "\"Vamos ver mês que vem\"" },
];
export const CHURN_LABEL = Object.fromEntries(CHURN_SIGNALS.map((s) => [s.key, s.label]));

export function churnFloor(signals: string[]): HealthClass | null {
  if (!signals.length) return null;
  const grave = signals.some((s) => CHURN_SIGNALS.find((c) => c.key === s)?.grave);
  return grave || signals.length >= 2 ? "VERMELHO" : "AMARELO";
}

// ------------------------------------------------------------------ Jornada do cliente (CS)

export const CS_JOURNEY = [
  { key: "ONBOARDING", label: "Onboarding", desc: "Entrada imediata no grupo, agendar a call de onboarding e fazer a call em 5 etapas." },
  { key: "KICKOFF", label: "Kickoff", desc: "Plano de ação dos primeiros 15 dias, com entregas e responsáveis." },
  { key: "ACOMPANHAMENTO", label: "Acompanhamento", desc: "Execução, check-in semanal em dia fixo e health score atualizado." },
  { key: "RENOVACAO", label: "Renovação", desc: "Conversa de renovação 30 a 45 dias antes do fim do contrato, com resultados na mão." },
] as const;

export const ONBOARDING_CALL_STEPS = [
  "Abertura e alinhamento de agenda (o que vamos fazer hoje)",
  "Contexto do negócio: produto, ticket, público, concorrentes, sazonalidade",
  "Objetivo e meta: o que é sucesso em 90 dias, com número",
  "Expectativa e combinados: prazos, aprovação, envio de material, canal de comunicação",
  "Próximos passos: kickoff, plano de 15 dias e dia fixo do check-in",
];

export const ONBOARDING_RECORD_FIELDS = [
  { key: "objetivo", label: "Objetivo principal do cliente" },
  { key: "meta", label: "Meta em número (90 dias)" },
  { key: "dores", label: "Dores e problemas que trouxeram o cliente" },
  { key: "expectativa", label: "Expectativa declarada (o que ele espera ver e quando)" },
  { key: "combinados", label: "Combinados (aprovação, material, canal, horários)" },
  { key: "riscos", label: "Riscos percebidos na call" },
  { key: "decisor", label: "Quem decide e quem aprova" },
];

export const CHECKIN_QUESTIONS = [
  { key: "done", label: "O que foi feito na semana" },
  { key: "working", label: "O que está funcionando" },
  { key: "notWorking", label: "O que não está funcionando" },
  { key: "nextFocus", label: "Foco da próxima semana" },
  { key: "risk", label: "Riscos ou pontos de atenção" },
] as const;

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** Rotinas de CS da Pant. */
export const CS_ROUTINES = {
  diaria: ["Responder clientes no mesmo dia", "Olhar clientes vermelhos e o que foi combinado", "Registrar no sistema toda conversa importante"],
  semanal: ["Check-in de cada cliente no dia fixo", "Atualizar health score (valor, expectativa, sinais de churn)", "Reunião de carteira: vermelhos e amarelos com plano e dono"],
  mensal: ["Revisão da carteira inteira", "Revisão de churn: quem saiu, por quê, o que mudar", "Lista de renovações dos próximos 45 dias", "Oportunidades de expansão (upsell e indicação)"],
};

// ------------------------------------------------------------------ Comercial (CRM Pant)

export const PANT_PIPELINE: { key: string; label: string; color: string }[] = [
  { key: "NOVO", label: "Entrada", color: "sky" },
  { key: "CONTATO", label: "Abordagem", color: "sky" },
  { key: "QUALIFICADO", label: "Qualificação", color: "violet" },
  { key: "REUNIAO_AGENDADA", label: "Agendado", color: "violet" },
  { key: "CONFIRMADO", label: "Confirmado", color: "violet" },
  { key: "REUNIAO_FEITA", label: "Reunião realizada", color: "amber" },
  { key: "PROPOSTA", label: "Proposta / análise", color: "amber" },
  { key: "GANHO", label: "Fechado", color: "emerald" },
  { key: "PERDIDO", label: "Perdido", color: "red" },
];

export const LOSS_TYPES: Record<string, string> = {
  PRECO: "Preço",
  TIMING: "Momento / timing",
  SEM_FIT: "Sem fit com o ICP",
  CONCORRENTE: "Fechou com concorrente",
  SUMIU: "Sumiu / sem resposta",
  NO_SHOW: "Não compareceu",
  DECISOR: "Decisor não participou",
  OUTRO: "Outro",
};

/** Campos que precisam estar preenchidos antes da call. */
export const PRE_CALL_FIELDS = [
  { key: "channel", label: "Canal" },
  { key: "painPoint", label: "Dor" },
  { key: "goal", label: "Objetivo" },
  { key: "urgency", label: "Urgência" },
  { key: "icpFit", label: "ICP sim/não" },
  { key: "notes", label: "Histórico" },
  { key: "meetingAt", label: "Horário da call" },
  { key: "awareness", label: "Etapa do funil / consciência" },
  { key: "expectation", label: "Expectativa" },
] as const;

export const SPIN_FIELDS = [
  { key: "situacao", label: "Situação (como é hoje)" },
  { key: "problema", label: "Problema (o que trava)" },
  { key: "implicacao", label: "Implicação (quanto custa não resolver)" },
  { key: "necessidade", label: "Necessidade (o que ele quer que aconteça)" },
  { key: "objecoes", label: "Objeções que apareceram" },
  { key: "termometro", label: "Termômetro 0 a 10" },
  { key: "decisao", label: "Decisão" },
  { key: "proximoPasso", label: "Próximo passo (com data)" },
] as const;

/** Anti no-show: confirmações depois de agendar. */
export const CONFIRMATIONS = [
  { key: "imediata", label: "Confirmação imediata (após agendar)" },
  { key: "vespera", label: "Véspera" },
  { key: "uma_hora", label: "1 hora antes" },
  { key: "cinco_min", label: "5 minutos antes (link)" },
];

export const KPI_CHANNELS: Record<string, string> = {
  ANUNCIO: "Anúncios",
  SOCIAL_SELLING: "Social selling",
  OUTBOUND: "Outbound",
  WEBINAR: "Webinar",
  INDICACAO: "Indicação",
};

/** Referências Pant. min/max = faixa saudável; dir indica se maior é melhor. */
export const BENCHMARKS = [
  { key: "ctr", label: "CTR do anúncio", ref: "acima de 1%", min: 0.01, dir: "up" as const, unit: "pct" as const },
  { key: "cpl", label: "Custo por lead", ref: "R$15 a R$30 (saúde R$70 a R$150)", max: 30, dir: "down" as const, unit: "brl" as const },
  { key: "mql", label: "Taxa de MQL", ref: "cerca de 30%", min: 0.3, dir: "up" as const, unit: "pct" as const },
  { key: "conexao", label: "Taxa de conexão", ref: "cerca de 30%", min: 0.3, dir: "up" as const, unit: "pct" as const },
  { key: "dm", label: "Resposta de DM", ref: "30% a 38%", min: 0.3, dir: "up" as const, unit: "pct" as const },
  { key: "showup", label: "Show-up (comparecimento)", ref: "70% a 85%", min: 0.7, dir: "up" as const, unit: "pct" as const },
  { key: "fechamento", label: "Fechamento", ref: "40% a 50%", min: 0.4, dir: "up" as const, unit: "pct" as const },
];

export const SALES_RITUALS = [
  { key: "daily", label: "Daily comercial (15 a 30 min): números de ontem, meta de hoje, travas" },
  { key: "conversas", label: "Revisão de conversas (prints e áudios da semana)" },
  { key: "roleplay", label: "Roleplay de objeções" },
  { key: "sdr_closer", label: "Alinhamento SDR e closer (qualidade dos agendamentos)" },
  { key: "crm", label: "CRM em tempo real: toda conversa registrada no mesmo dia" },
];

// ------------------------------------------------------------------ PantFinance

export const COST_CLASSES: Record<string, { label: string; desc: string }> = {
  ESSENCIAL: { label: "Essencial", desc: "Sem isso a operação para (equipe base, ferramentas de produção, impostos)." },
  ALAVANCADOR: { label: "Alavancador", desc: "Faz crescer: tráfego da BRJ, comercial, contratações para escalar." },
  OPCIONAL: { label: "Opcional", desc: "Dá para cortar sem parar a operação." },
};

/** Reserva: fase 1 = 1 mês de custo fixo essencial, fase 2 = 2 meses, fase 3 = 3 meses (meta BRJ). */
export const RESERVE_PHASES = [1, 2, 3];

/** Ordem de alocação do dinheiro que entra. */
export const ALLOCATION_ORDER = [
  "Impostos e obrigações",
  "Custos essenciais do mês",
  "Reserva até a fase atual",
  "Alavancadores (crescimento)",
  "Pró-labore e distribuição",
  "Opcionais",
];

export const BPO_QUESTIONS = [
  "Quanto entrou e quanto saiu na semana?",
  "Quanto temos em caixa hoje (por conta)?",
  "O que vence nos próximos 7 dias, a pagar e a receber?",
  "Quem está atrasado e qual a ação de cobrança?",
  "Algum custo novo ou fora do previsto?",
  "O caixa dos próximos 30/60/90 dias fecha?",
  "A reserva está na fase planejada?",
];

export const RITUAL_30 = [
  { week: 1, label: "Semana 1: fechar o mês anterior (competência e caixa), DRE e indicadores" },
  { week: 2, label: "Semana 2: revisar custos (essencial, alavancador, opcional) e cortar opcionais" },
  { week: 3, label: "Semana 3: projeção 30/60/90 e plano de cobrança" },
  { week: 4, label: "Semana 4: metas do próximo mês (MRR, CAC, margem) e alocação" },
];

// ------------------------------------------------------------------ Arsenal (aba de processos)

export const ARSENAL_MODULES: { key: string; title: string; summary: string; checklist: string[] }[] = [
  {
    key: "cs_jornada",
    title: "Jornada do cliente (CS)",
    summary: "Onboarding, kickoff com plano de 15 dias, acompanhamento com check-in semanal e renovação 30 a 45 dias antes.",
    checklist: ["Cliente entra no grupo no dia do fechamento", "Call de onboarding agendada em até 48h", "Registro pós-onboarding preenchido", "Kickoff com plano de 15 dias", "Dia fixo de check-in definido"],
  },
  {
    key: "health",
    title: "Health score",
    summary: "Seis dimensões de 0 a 10 (engajamento, adoção, resultado, valor, expectativa, risco financeiro) mais a entrega da BRJ. Verde, amarelo ou vermelho.",
    checklist: ["Check-in registrado toda semana", "Sinais de churn marcados", "Vermelho com intervenção em 24 a 48h", "Amarelo com conversa na semana"],
  },
  {
    key: "churn",
    title: "Sinais de churn e intervenção",
    summary: "Demora, parou de aprovar, reclama de preço, não vê resultado, compara, muda o tom, some do check-in, fala em pausar.",
    checklist: ["Sinal registrado no check-in", "Plano de recuperação com dono e data", "Revisão mensal de churn"],
  },
  {
    key: "renovacao",
    title: "Renovação e expansão",
    summary: "Lista de renovações dos próximos 45 dias, conversa com resultados e proposta de continuidade ou upgrade.",
    checklist: ["Renovações de 45 dias revisadas", "Relatório de resultados pronto antes da conversa", "Oportunidade de upsell anotada"],
  },
  {
    key: "crm",
    title: "CRM e pipeline",
    summary: "Entrada, abordagem, qualificação, agendado, confirmado, reunião realizada, proposta, fechado ou perdido com o tipo de perda.",
    checklist: ["Campos pré-call preenchidos", "Confirmações anti no-show", "Resumo SPIN e termômetro após a call", "Próximo passo com data", "Tipo de perda em todo perdido"],
  },
  {
    key: "kpis",
    title: "KPIs diários do comercial",
    summary: "Verba, leads, MQLs, taxa de MQL, custo por MQL, agendadas, realizadas, taxas e ticket, todos os dias.",
    checklist: ["KPI do dia lançado até as 18h", "Comparar com as referências Pant", "Ação definida para a taxa mais fraca"],
  },
  {
    key: "rituais",
    title: "Rituais comerciais",
    summary: "Daily, revisão de conversas, roleplay e alinhamento SDR e closer.",
    checklist: SALES_RITUALS.map((r) => r.label),
  },
  {
    key: "fin_base",
    title: "PantFinance: base",
    summary: "Competência separada de caixa, MRR separado de TCV, custos classificados e reserva em fases.",
    checklist: ["Toda saída com classe de custo", "Toda receita com competência", "Contas a pagar lançadas"],
  },
  {
    key: "fin_indicadores",
    title: "Indicadores financeiros",
    summary: "MRR novo, churn, ARR, TCV vendido, CAC, LTV, LTV/CAC, payback, margem, ponto de equilíbrio e EBITDA.",
    checklist: ["Indicadores revisados no fechamento", "Margem comparada às referências BRJ (30/35/50%)"],
  },
  {
    key: "fin_caixa",
    title: "Caixa 30/60/90",
    summary: "Recebimentos confirmados, prováveis e oportunidades contra as contas a pagar dos próximos 90 dias.",
    checklist: ["Painel 30/60/90 revisado na semana", "Buraco de caixa com plano"],
  },
  {
    key: "fin_bpo",
    title: "BPO financeiro semanal",
    summary: "45 a 60 minutos por semana respondendo as 7 perguntas do financeiro.",
    checklist: BPO_QUESTIONS,
  },
  {
    key: "cultura",
    title: "Cultura do Aço",
    summary: "Número todo dia, CRM em tempo real, combinado é cumprido e todo problema chega com proposta de solução.",
    checklist: ["KPIs diários lançados", "CRM atualizado em tempo real", "Combinados com data e dono"],
  },
];

// ------------------------------------------------------------------ Processos Pant (entram na lista de processos e nas recorrências)

const e = (n: number, etapa: string, como: string, funcao: string, min: number, sla = "", ferramenta = "BRJ OS", saida = "", atencao = "") => ({
  n, etapa, como, funcao, min, sla, ferramenta, entrada: "", saida, pronto: "", atencao,
});

export const PANT_PROCESSOS: Processo[] = [
  {
    id: "CS01", area: "Sucesso do cliente", nome: "Onboarding CS e kickoff (plano de 15 dias)",
    objetivo: "Cliente começa com objetivo, meta e combinados claros, e vê entrega nos primeiros 15 dias",
    gatilho: "Contrato fechado", dono: "Gestor(a) de Operações", base: "Cliente novo",
    etapas: [
      e(1, "Entrada imediata", "Criar o grupo, mensagem de boas-vindas e próximos passos no mesmo dia.", "Gestor(a) de Operações", 15, "D0", "WhatsApp"),
      e(2, "Agendar a call de onboarding", "Marcar em até 48h com quem decide e com quem aprova.", "Gestor(a) de Operações", 10, "D0–D2"),
      e(3, "Call de onboarding em 5 etapas", ONBOARDING_CALL_STEPS.join(" · "), "Gestor(a) de Operações", 60, "D2", "Meet"),
      e(4, "Registro pós-onboarding", "Preencher no sistema: objetivo, meta, dores, expectativa, combinados, riscos e decisor.", "Gestor(a) de Operações", 15, "D2", "BRJ OS · Sucesso do cliente", "Registro salvo"),
      e(5, "Kickoff com plano de 15 dias", "Lista de entregas dos primeiros 15 dias com responsável e data, apresentada ao cliente.", "Gestor(a) de Operações", 30, "D3–D5", "BRJ OS", "Plano de 15 dias"),
      e(6, "Definir dia fixo do check-in", "Escolher o dia da semana do check-in e avisar o cliente.", "Gestor(a) de Operações", 5, "D5"),
    ],
  },
  {
    id: "CS02", area: "Sucesso do cliente", nome: "Check-in semanal do cliente",
    objetivo: "Manter o cliente engajado, medir percepção de valor e pegar sinal de churn cedo",
    gatilho: "Toda semana, no dia fixo do cliente", dono: "Gestor(a) de Operações", base: "Clientes ativos",
    etapas: [
      e(1, "Levantar os números da semana", "Instagram, GMN e anúncios do cliente (skills instagram-check-semanal e gmb-check-semanal, aba Resultados).", "Gestor(a) de Operações", 10, "Dia fixo", "Claude · BRJ OS"),
      e(2, "Mandar o check-in", "Mensagem com o que foi feito, números da semana e o foco da próxima.", "Gestor(a) de Operações", 10, "Dia fixo", "WhatsApp"),
      e(3, "Registrar no sistema", "Feito, funcionando, não funcionando, foco, riscos, nota de valor e de expectativa, sinais de churn.", "Gestor(a) de Operações", 5, "Mesmo dia", "BRJ OS · Sucesso do cliente", "Check-in salvo"),
      e(4, "Agir pela cor", "Verde: manter e buscar expansão. Amarelo: conversa na semana. Vermelho: intervenção em 24 a 48h.", "Gestor(a) de Operações", 5, "", "BRJ OS", "", "Vermelho sem ação vira churn"),
    ],
  },
  {
    id: "CS03", area: "Sucesso do cliente", nome: "Intervenção em cliente vermelho",
    objetivo: "Recuperar o cliente em risco antes do pedido de cancelamento",
    gatilho: "Health score vermelho ou sinal grave de churn", dono: "Gestor(a) de Operações", base: "Clientes vermelhos",
    etapas: [
      e(1, "Diagnóstico", "Ler o histórico, check-ins, tarefas atrasadas e números. Separar fato de percepção.", "Gestor(a) de Operações", 20, "D0"),
      e(2, "Call com o decisor", "Ouvir, reconhecer o que falhou e propor plano com datas.", "Gestor(a) de Operações", 30, "D1–D2", "Meet"),
      e(3, "Plano de recuperação", "Ações com dono e data no sistema; acompanhar no check-in seguinte.", "Gestor(a) de Operações", 15, "D2", "BRJ OS", "Plano registrado"),
    ],
  },
  {
    id: "CS04", area: "Sucesso do cliente", nome: "Revisão mensal da carteira e do churn",
    objetivo: "Visão da carteira inteira, aprendizados de churn e oportunidades de expansão",
    gatilho: "Todo mês", dono: "Gestor(a) de Operações", base: "Carteira",
    etapas: [
      e(1, "Revisar a carteira por cor", "Verdes, amarelos e vermelhos com tendência.", "Gestor(a) de Operações", 30, "Até D5"),
      e(2, "Revisão de churn", "Quem saiu ou pausou, motivo real e o que muda no processo.", "Gestor(a) de Operações", 20, "Até D5"),
      e(3, "Renovações e expansão", "Contratos que vencem em 45 dias e clientes verdes com espaço para upsell.", "Comercial", 20, "Até D5"),
    ],
  },
  {
    id: "COM01", area: "Comercial", nome: "Daily comercial e KPIs do dia",
    objetivo: "Número todo dia e ação na taxa mais fraca",
    gatilho: "Todo dia útil", dono: "Comercial", base: "Fixo",
    etapas: [
      e(1, "Lançar os KPIs de ontem", "Verba, leads, MQLs, abordagens, respostas, conexões, agendadas, realizadas e vendas por canal.", "Comercial", 10, "Até 10h", "BRJ OS · Comercial"),
      e(2, "Comparar com as referências Pant", "CTR > 1%, MQL ~30%, show-up 70 a 85%, fechamento 40 a 50%.", "Comercial", 5),
      e(3, "Daily", "15 a 30 min: números, meta de hoje e travas.", "Comercial", 20),
    ],
  },
  {
    id: "FIN01", area: "Financeiro", nome: "BPO financeiro semanal",
    objetivo: "Caixa sob controle toda semana, sem surpresa",
    gatilho: "Toda semana", dono: "Financeiro / ADM", base: "Fixo",
    etapas: [
      e(1, "Conciliar entradas e saídas", "Lançar tudo da semana com competência e classe de custo.", "Financeiro / ADM", 20, "", "BRJ OS · Financeiro"),
      e(2, "Responder as 7 perguntas", BPO_QUESTIONS.join(" · "), "Financeiro / ADM", 20, "", "BRJ OS · Financeiro"),
      e(3, "Cobranças e contas a pagar", "Cobrar atrasados e programar os pagamentos dos próximos 7 dias.", "Financeiro / ADM", 15),
    ],
  },
];
