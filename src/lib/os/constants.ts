// Rótulos e cores do BRJ OS. Tudo que aparece na tela passa por aqui.

export const CLIENT_STATUS: Record<string, { label: string; color: string }> = {
  ONBOARDING: { label: "Onboarding", color: "violet" },
  ATIVO: { label: "Ativo", color: "emerald" },
  PAUSADO: { label: "Pausado", color: "amber" },
  ENCERRADO: { label: "Encerrado", color: "zinc" },
};

export const SERVICES: Record<string, { label: string; short: string; processes: string[] }> = {
  POSICIONAMENTO: { label: "Plano de Posicionamento", short: "Posic.", processes: ["P05"] },
  SOCIAL_MEDIA: { label: "Social Media", short: "Social", processes: ["P24", "P06", "P07", "P09", "P10", "P11", "P12"] },
  CAPTACAO: { label: "Captação de vídeo", short: "Captação", processes: ["P08"] },
  TRAFEGO: { label: "Tráfego Pago", short: "Tráfego", processes: ["P14", "P15"] },
  GMN: { label: "Google Meu Negócio", short: "GMN", processes: ["P16", "P17"] },
  LANDING_PAGE: { label: "Landing Page", short: "LP", processes: ["P18"] },
  CQC: { label: "CQC (trackeamento)", short: "CQC", processes: [] },
  SOFIA: { label: "SOFIA (IA + CRM)", short: "SOFIA", processes: [] },
  AGENTE_META: { label: "Agente Meta", short: "Agente", processes: [] },
};

export const TASK_STATUS: { key: string; label: string; color: string }[] = [
  { key: "BACKLOG", label: "Backlog", color: "zinc" },
  { key: "A_FAZER", label: "A fazer", color: "sky" },
  { key: "FAZENDO", label: "Fazendo", color: "violet" },
  { key: "REVISAO", label: "Aprovação interna", color: "amber" },
  { key: "AJUSTE", label: "Ajuste", color: "orange" },
  { key: "CONCLUIDO", label: "Concluído", color: "emerald" },
];
export const TASK_STATUS_LABEL = Object.fromEntries(TASK_STATUS.map((s) => [s.key, s.label]));

export const TASK_TYPES: Record<string, { label: string; icon: string; defaultMin: number }> = {
  VIDEO: { label: "Vídeo", icon: "🎬", defaultMin: 88 },
  ARTE: { label: "Arte / carrossel", icon: "🎨", defaultMin: 83 },
  ROTEIRO: { label: "Roteiro / copy / legenda", icon: "✍️", defaultMin: 60 },
  CAPTACAO: { label: "Captação", icon: "📹", defaultMin: 180 },
  AGENDAMENTO: { label: "Agendamento", icon: "🗓️", defaultMin: 20 },
  GMN: { label: "Google Meu Negócio", icon: "📍", defaultMin: 60 },
  TRAFEGO: { label: "Tráfego", icon: "📈", defaultMin: 60 },
  LANDING_PAGE: { label: "Landing page", icon: "🌐", defaultMin: 240 },
  CX: { label: "Relacionamento (CX)", icon: "💬", defaultMin: 15 },
  COMERCIAL: { label: "Comercial", icon: "🤝", defaultMin: 30 },
  FINANCEIRO: { label: "Financeiro", icon: "💰", defaultMin: 30 },
  ONBOARDING: { label: "Onboarding", icon: "🚀", defaultMin: 20 },
  ADM: { label: "Administrativo", icon: "📁", defaultMin: 30 },
  OUTRO: { label: "Outro", icon: "•", defaultMin: 30 },
};

export const PRIORITY: Record<string, { label: string; color: string; rank: number }> = {
  URGENTE: { label: "Urgente", color: "red", rank: 0 },
  ALTA: { label: "Alta", color: "orange", rank: 1 },
  NORMAL: { label: "Normal", color: "zinc", rank: 2 },
  BAIXA: { label: "Baixa", color: "zinc", rank: 3 },
};

/** Tipo de tarefa a partir da função do Manual de Processos. */
export function typeFromFuncao(funcao: string, processId?: string): string {
  if (processId === "P04") return "ONBOARDING";
  if (processId === "P07") return "ROTEIRO";
  if (processId && ["P16", "P17"].includes(processId)) return "GMN";
  if (processId && ["P14", "P15"].includes(processId)) return "TRAFEGO";
  if (processId === "P18") return "LANDING_PAGE";
  if (processId && ["P19", "P20"].includes(processId)) return "CX";
  if (processId && ["P21", "P01", "P02", "P03"].includes(processId)) return "COMERCIAL";
  if (processId === "P22") return "FINANCEIRO";
  if (processId === "P08") return "CAPTACAO";
  if (processId === "P12") return "AGENDAMENTO";
  const f = funcao.toLowerCase();
  if (f.includes("vídeo")) return "VIDEO";
  if (f.includes("designer")) return "ARTE";
  if (f.includes("copy")) return "ROTEIRO";
  return "ADM";
}

export const CONTENT_STATUS: Record<string, string> = {
  DRAFT: "rascunho",
  INTERNAL_REVIEW: "revisão interna",
  INTERNAL_DONE: "pronto p/ cliente",
  PENDING: "aguardando cliente",
  OPEN: "aguardando cliente",
  ADJUSTMENT: "ajuste",
  APPROVED: "aprovado",
  REJECTED: "reprovado",
  SCHEDULED: "agendado",
  PUBLISHED: "publicado",
};

export const LEAD_STAGES: { key: string; label: string; color: string }[] = [
  { key: "NOVO", label: "Novo", color: "sky" },
  { key: "CONTATO", label: "Em contato", color: "sky" },
  { key: "QUALIFICADO", label: "Qualificado", color: "violet" },
  { key: "REUNIAO_AGENDADA", label: "Reunião agendada", color: "violet" },
  { key: "REUNIAO_FEITA", label: "Reunião feita", color: "amber" },
  { key: "PROPOSTA", label: "Proposta", color: "amber" },
  { key: "GANHO", label: "Ganho", color: "emerald" },
  { key: "PERDIDO", label: "Perdido", color: "red" },
];
export const LEAD_STAGE_LABEL = Object.fromEntries(LEAD_STAGES.map((s) => [s.key, s.label]));

export const CHANNELS: Record<string, string> = {
  ANUNCIO_FORMULARIO: "Anúncio (formulário)",
  ANUNCIO_WHATSAPP: "Anúncio (WhatsApp)",
  OUTBOUND: "Prospecção ativa",
  INDICACAO: "Indicação",
  ORGANICO: "Instagram orgânico",
  SITE: "Site",
  RENOVACAO: "Renovação / upsell",
  OUTRO: "Outro",
};

export const EVENT_TYPES: Record<string, { label: string; icon: string }> = {
  CONTRATO: { label: "Contrato", icon: "📝" },
  ONBOARDING: { label: "Onboarding", icon: "🚀" },
  ENTREGA: { label: "Entrega", icon: "✅" },
  CONTEUDO: { label: "Conteúdo", icon: "🎞️" },
  REUNIAO: { label: "Reunião", icon: "🗣️" },
  RESULTADO: { label: "Resultado", icon: "📈" },
  FINANCEIRO: { label: "Financeiro", icon: "💰" },
  ALERTA: { label: "Alerta", icon: "⚠️" },
  MARCO: { label: "Marco", icon: "⭐" },
  NOTA: { label: "Nota", icon: "🗒️" },
};

export const GOAL_METRICS: Record<string, { label: string; direction: "MAIOR_MELHOR" | "MENOR_MELHOR"; unit: "num" | "brl" }> = {
  LEADS: { label: "Leads", direction: "MAIOR_MELHOR", unit: "num" },
  CONVERSAS: { label: "Conversas no WhatsApp", direction: "MAIOR_MELHOR", unit: "num" },
  CPL: { label: "Custo por lead", direction: "MENOR_MELHOR", unit: "brl" },
  AGENDAMENTOS: { label: "Agendamentos", direction: "MAIOR_MELHOR", unit: "num" },
  SEGUIDORES: { label: "Novos seguidores", direction: "MAIOR_MELHOR", unit: "num" },
  AVALIACOES_GMN: { label: "Avaliações no Google", direction: "MAIOR_MELHOR", unit: "num" },
  FATURAMENTO: { label: "Faturamento do cliente", direction: "MAIOR_MELHOR", unit: "brl" },
  ROAS: { label: "ROAS", direction: "MAIOR_MELHOR", unit: "num" },
};

export const FIN_CATEGORIES = {
  ENTRADA: ["Mensalidade de cliente", "Setup / projeto avulso", "Produto (SOFIA, CQC, Agente)", "Outras receitas"],
  SAIDA: [
    "Equipe",
    "Pró-labore",
    "Ferramentas e softwares",
    "Tráfego da BRJ",
    "Impostos",
    "Equipamentos",
    "Deslocamento / captação",
    "Taxas bancárias",
    "Outras despesas",
  ],
};

export const ROLE_OPTIONS = [
  "Direção",
  "Gestor(a) de Operações",
  "Comercial",
  "Copy / Roteiro",
  "Editor(a) de Vídeo",
  "Designer",
  "Agendamento",
  "Gestor(a) de Tráfego",
  "Especialista GMN",
  "Web / Landing Page",
  "Financeiro / ADM",
];

export const TONE: Record<string, string> = {
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  orange: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  red: "bg-red-500/15 text-red-300 border-red-500/30",
  violet: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  sky: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  zinc: "bg-white/5 text-zinc-300 border-white/10",
};
