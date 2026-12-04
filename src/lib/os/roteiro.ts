// Regras da roteirização (antigo BRJ Operacional), puras e testáveis: etapas, status do período,
// distribuição de previsões e o layout padrão do roteiro. Sem banco aqui.

export type StageKey =
  | "PRE_ROTEIRO"
  | "ROTEIRIZACAO"
  | "APROVACAO_ROTEIRO"
  | "CAPTACAO"
  | "PRODUCAO"
  | "REVISAO_INTERNA"
  | "APROVACAO_CLIENTE"
  | "AJUSTE"
  | "CRIAR_CAPA"
  | "PRONTO_PROGRAMAR"
  | "CONCLUIDO";

// Uma única linha de etapas (antes eram dois controles paralelos: "status do calendário" e "fase do kanban").
export const STAGES: { key: StageKey; label: string; short: string; color: string; video: boolean; arte: boolean }[] = [
  { key: "PRE_ROTEIRO", label: "Pré-roteirização", short: "Pré", color: "zinc", video: true, arte: true },
  { key: "ROTEIRIZACAO", label: "Roteirização", short: "Roteiro", color: "sky", video: true, arte: true },
  { key: "APROVACAO_ROTEIRO", label: "Aprovação do roteiro", short: "Aprov. roteiro", color: "violet", video: true, arte: true },
  { key: "CAPTACAO", label: "Captação", short: "Captação", color: "fuchsia", video: true, arte: false },
  { key: "PRODUCAO", label: "Edição / design", short: "Produção", color: "sky", video: true, arte: true },
  { key: "REVISAO_INTERNA", label: "Revisão interna", short: "Rev. interna", color: "amber", video: true, arte: true },
  { key: "APROVACAO_CLIENTE", label: "Aprovação do cliente", short: "Aprov. cliente", color: "amber", video: true, arte: true },
  { key: "AJUSTE", label: "Ajuste solicitado", short: "Ajuste", color: "orange", video: true, arte: true },
  { key: "CRIAR_CAPA", label: "Criar capa", short: "Capa", color: "violet", video: true, arte: false },
  { key: "PRONTO_PROGRAMAR", label: "Pronto para programar", short: "Programar", color: "emerald", video: true, arte: true },
  { key: "CONCLUIDO", label: "Concluído", short: "Concluído", color: "emerald", video: true, arte: true },
];
export const STAGE = Object.fromEntries(STAGES.map((s) => [s.key, s])) as Record<StageKey, (typeof STAGES)[number]>;
export const STAGE_ORDER = Object.fromEntries(STAGES.map((s, i) => [s.key, i])) as Record<StageKey, number>;

export function stagesFor(type: string) {
  return STAGES.filter((s) => (type === "ARTE" ? s.arte : s.video));
}

// Textos que o Sistema de Aprovação (e o BRJ Operacional antigo) usam → etapa.
const LABEL_TO_STAGE: Record<string, StageKey> = {
  "pré-roteirização": "PRE_ROTEIRO",
  "roteirização": "ROTEIRIZACAO",
  "aprovação de roteirização": "APROVACAO_ROTEIRO",
  "aprovação do roteiro": "APROVACAO_ROTEIRO",
  "captação de vídeos": "CAPTACAO",
  "captação": "CAPTACAO",
  "edição de arte": "PRODUCAO",
  "edição de vídeo": "PRODUCAO",
  "edição / design": "PRODUCAO",
  "aguardando conexão do sistema de aprovações": "PRODUCAO",
  "revisão interna": "REVISAO_INTERNA",
  "aprovação cliente": "APROVACAO_CLIENTE",
  "aprovação do cliente": "APROVACAO_CLIENTE",
  "cliente/interno pede ajuste": "AJUSTE",
  "ajuste solicitado": "AJUSTE",
  "criar capa": "CRIAR_CAPA",
  "pronto para programar": "PRONTO_PROGRAMAR",
  "concluído": "CONCLUIDO",
  "concluido": "CONCLUIDO",
};
export function stageFromLabel(label: string | null | undefined): StageKey | null {
  if (!label) return null;
  return LABEL_TO_STAGE[label.trim().toLowerCase()] ?? null;
}
/** Texto antigo (script_tarefa) para quem ainda lê no formato do BRJ Operacional. */
export function legacyLabel(stage: string, type: string): string {
  if (stage === "PRODUCAO") return type === "ARTE" ? "Edição de Arte" : "Edição de Vídeo";
  if (stage === "AJUSTE") return "Cliente/interno pede ajuste";
  if (stage === "APROVACAO_CLIENTE") return "Aprovação Cliente";
  if (stage === "REVISAO_INTERNA") return "Revisão Interna";
  if (stage === "CRIAR_CAPA") return "Criar Capa";
  if (stage === "APROVACAO_ROTEIRO") return "Aprovação de Roteirização";
  if (stage === "CAPTACAO") return "Captação de Vídeos";
  return STAGE[stage as StageKey]?.label ?? stage;
}

/** Fase do kanban antigo (índice por tipo) → etapa. */
export function stageFromLegacyPhase(phase: number | null | undefined, type: string): StageKey | null {
  if (phase == null) return null;
  const video: StageKey[] = ["PRE_ROTEIRO", "ROTEIRIZACAO", "APROVACAO_ROTEIRO", "CAPTACAO", "PRODUCAO", "REVISAO_INTERNA", "AJUSTE", "CRIAR_CAPA", "PRONTO_PROGRAMAR"];
  const arte: StageKey[] = ["PRE_ROTEIRO", "ROTEIRIZACAO", "APROVACAO_ROTEIRO", "PRODUCAO", "REVISAO_INTERNA", "AJUSTE", "CRIAR_CAPA", "PRONTO_PROGRAMAR"];
  const list = type === "ARTE" ? arte : video;
  return phase >= list.length ? "CONCLUIDO" : list[phase] ?? null;
}

export const CAPTURE: Record<string, { label: string; color: string; next: string }> = {
  AGUARDANDO: { label: "Aguardando captação", color: "amber", next: "AGENDADA" },
  AGENDADA: { label: "Captação agendada", color: "sky", next: "CAPTADO" },
  CAPTADO: { label: "Captado", color: "emerald", next: "NAO_PRECISA" },
  NAO_PRECISA: { label: "Sem captação", color: "zinc", next: "AGUARDANDO" },
};

export const FORMATS: Record<string, string> = { REELS: "Reels", CARROSSEL: "Carrossel", ESTATICO: "Estático", STORIES: "Stories" };

// ---------------------------------------------------------------- datas (YYYY-MM-DD, sem fuso)

export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const fromYmd = (s: string) => new Date(s + "T00:00:00.000Z");
const addD = (s: string, n: number) => {
  const d = fromYmd(s);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
};
const weekday = (s: string) => fromYmd(s).getUTCDay(); // 0 = domingo

/** Data efetiva do post no calendário: a data de postagem quando existe, senão a previsão. */
export function effectiveDate(s: { postDate: Date | string | null; plannedDate: Date | string | null }): string | null {
  const v = s.postDate ?? s.plannedDate;
  if (!v) return null;
  return typeof v === "string" ? v.slice(0, 10) : ymd(v);
}

/** Prazo do roteiro do mês: cai no mês anterior, no dia combinado (padrão 25). */
export function defaultScriptDeadline(month: string, day: number): string {
  const [y, m] = month.split("-").map(Number);
  const lastPrev = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  const prev = new Date(Date.UTC(y, m - 2, Math.min(day, lastPrev)));
  return ymd(prev);
}

export function monthsFrom(start: string, count: number): string[] {
  const [y, m] = start.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7));
}

/**
 * Status do período (antes "verde/amarelo/vermelho" do card): conta os roteiros DO MÊS DO PERÍODO
 * (o sistema antigo contava os do mês aberto na tela, o que deixava cliente verde por engano).
 */
export function periodStatus(p: { scriptsTarget: number; scriptDeadline: Date | null; okOverride: boolean }, count: number, today: string) {
  if (p.okOverride || count >= p.scriptsTarget) return { key: "verde", label: "Em dia", color: "emerald" } as const;
  if (!p.scriptDeadline) return { key: "neutro", label: "Sem prazo", color: "zinc" } as const;
  const dl = ymd(p.scriptDeadline);
  if (dl < today) return { key: "vermelho", label: "Atrasado", color: "red" } as const;
  const days = Math.round((fromYmd(dl).getTime() - fromYmd(today).getTime()) / 86400000);
  if (days <= 5) return { key: "amarelo", label: `Vence em ${days}d`, color: "amber" } as const;
  return { key: "neutro", label: `Faltam ${p.scriptsTarget - count}`, color: "sky" } as const;
}

/**
 * Distribui previsões de postagem respeitando as regras da BRJ:
 *  - nunca domingo; nunca dois dias seguidos (checa o dia ANTES e o dia DEPOIS: o sistema antigo só olhava o anterior)
 *  - alterna feed (arte) e reels (vídeo), começando pelo oposto do último post
 *  - 3 posts/semana: ao menos 1 dia livre entre posts; 2 posts/semana: ao menos 2 dias livres
 *  - nunca no passado e nunca em dia já ocupado do cliente
 */
export function distributeDates(opts: {
  pending: { id: string; type: string }[];
  occupied: { date: string; type: string }[];
  postsPerWeek: number;
  startFrom?: string | null;
  today: string;
}): { id: string; date: string }[] {
  const occupied = new Set(opts.occupied.map((o) => o.date));
  const last = [...opts.occupied].sort((a, b) => a.date.localeCompare(b.date)).pop();
  const gap = opts.postsPerWeek <= 2 ? 2 : 1; // dias livres mínimos entre posts
  const artes = opts.pending.filter((p) => p.type === "ARTE");
  const videos = opts.pending.filter((p) => p.type !== "ARTE");
  const ordered: { id: string; type: string }[] = [];
  let next = last?.type === "ARTE" ? "VIDEO" : "ARTE";
  while (artes.length || videos.length) {
    const pick = (next === "ARTE" ? artes.shift() : videos.shift()) ?? artes.shift() ?? videos.shift()!;
    ordered.push(pick);
    next = pick.type === "ARTE" ? "VIDEO" : "ARTE";
  }
  const tomorrow = addD(opts.today, 1);
  let cursor = opts.startFrom && opts.startFrom > opts.today ? opts.startFrom : last ? addD(last.date, gap + 1) : tomorrow;
  if (cursor < tomorrow) cursor = tomorrow;
  const free = (d: string) => {
    if (weekday(d) === 0 || occupied.has(d)) return false;
    for (let k = 1; k <= gap; k++) if (occupied.has(addD(d, -k)) || occupied.has(addD(d, k))) return false;
    return true;
  };
  const out: { id: string; date: string }[] = [];
  for (const item of ordered) {
    let tries = 0;
    while (!free(cursor) && tries++ < 400) cursor = addD(cursor, 1);
    occupied.add(cursor);
    out.push({ id: item.id, date: cursor });
    cursor = addD(cursor, gap + 1);
  }
  return out;
}

/** Problemas do calendário de um cliente (regras da BRJ) para avisar na tela. */
export function calendarIssues(posts: { date: string; type: string; title: string }[], postsPerWeek: number): string[] {
  const sorted = [...posts].sort((a, b) => a.date.localeCompare(b.date));
  const gap = postsPerWeek <= 2 ? 2 : 1;
  const issues: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i];
    if (weekday(p.date) === 0) issues.push(`${p.date.slice(8)}/${p.date.slice(5, 7)}: post no domingo`);
    const n = sorted[i + 1];
    if (!n) continue;
    const diff = Math.round((fromYmd(n.date).getTime() - fromYmd(p.date).getTime()) / 86400000);
    if (diff === 0) issues.push(`${n.date.slice(8)}/${n.date.slice(5, 7)}: dois posts no mesmo dia`);
    else if (diff <= gap) issues.push(`${p.date.slice(8)}/${p.date.slice(5, 7)} e ${n.date.slice(8)}/${n.date.slice(5, 7)}: posts muito próximos`);
    if (n.type === p.type && p.type === "ARTE" && diff <= 3) issues.push(`${n.date.slice(8)}/${n.date.slice(5, 7)}: dois posts de feed seguidos (alternar com reels)`);
  }
  return Array.from(new Set(issues));
}

/** Nome padrão: "DD/MM · REEL 0X · Título" / "DD/MM · POST 0X · Título". */
export function standardName(s: { type: string; title: string | null }, date: string | null, n: number): string {
  const d = date ? `${date.slice(8, 10)}/${date.slice(5, 7)}` : "--/--";
  return `${d} · ${s.type === "ARTE" ? "POST" : "REEL"} ${String(n).padStart(2, "0")} · ${s.title ?? "Sem título"}`;
}

/** Layout padrão do campo Roteiro (aprovado em nov/2026). */
export function standardLayout(type: string): string {
  if (type === "ARTE")
    return `## Estratégia
Objetivo do post:
Linha editorial:
Oferta / campanha:

## Referências
-

## Ganchos (3 opções)
1.
2.
3.

## Cards
**Card 1 (capa)**
Imagem:
Texto na tela:

**Card 2**
Imagem:
Texto na tela:

**Card 3**
Imagem:
Texto na tela:

## Legenda
`;
  return `## Estratégia
Objetivo do vídeo:
Linha editorial:
Oferta / campanha:

## Referências
-

## Ganchos (3 opções)
1.
2.
3.

## Roteiro
**Bloco 1 (gancho, 0-3s)**
Imagem:
Texto na tela:
Fala:

**Bloco 2**
Imagem:
Texto na tela:
Fala:

**Bloco 3 (CTA)**
Imagem:
Texto na tela:
Fala:

## Legenda
`;
}

/** Prompt pronto para o Claude escrever/modelar o roteiro com o contexto do cliente. */
export function buildPrompt(c: {
  name: string;
  city: string | null;
  segment: string | null;
  audience: string | null;
  toneOfVoice: string | null;
  procedures: string[];
  promptBase: string | null;
}, s: { type: string; editorialLine: string | null; title: string | null; referenceUrl: string | null }, transcript?: string): string {
  const lines: string[] = [];
  lines.push(`Você é especialista em conteúdo para Instagram de ${c.segment || "negócios locais"}.`);
  if (transcript?.trim()) {
    lines.push("", "## VÍDEO DE REFERÊNCIA (transcrição)", transcript.trim(), "", `Modele a referência acima para o Instagram de ${c.name}${c.city ? `, de ${c.city}` : ""}.`);
  } else {
    lines.push(`Crie um ${s.type === "ARTE" ? "carrossel/post de feed" : "roteiro de Reels"} para o Instagram de ${c.name}${c.city ? `, de ${c.city}` : ""}.`);
  }
  if (s.title) lines.push(`Tema: ${s.title}`);
  if (s.editorialLine) lines.push(`Linha editorial: ${s.editorialLine}`);
  if (s.referenceUrl) lines.push(`Referência: ${s.referenceUrl}`);
  lines.push("", "## CLIENTE");
  if (c.audience) lines.push(`Público-alvo: ${c.audience}`);
  if (c.toneOfVoice) lines.push(`Tom de voz: ${c.toneOfVoice}`);
  if (c.procedures.length) lines.push(`Serviços/procedimentos: ${c.procedures.join(", ")}`);
  if (c.promptBase) lines.push("", c.promptBase);
  lines.push("", "## FORMATO", "Use exatamente este layout:", standardLayout(s.type), "Sem travessão (—). Linguagem simples, gancho forte nos 3 primeiros segundos.");
  return lines.join("\n");
}
