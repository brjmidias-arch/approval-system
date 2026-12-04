import { prisma } from "@/lib/prisma";

/** Itens marcados de um checklist guardado em Setting. */
export async function getChecklists(keys: string[]): Promise<Record<string, string[]>> {
  const rows = await prisma.setting.findMany({ where: { key: { in: keys.map((k) => `checklist:${k}`) } } });
  const out: Record<string, string[]> = Object.fromEntries(keys.map((k) => [k, []]));
  for (const r of rows) {
    try {
      out[r.key.slice("checklist:".length)] = JSON.parse(r.value);
    } catch {
      /* valor inválido: ignora */
    }
  }
  return out;
}

/** Semana ISO no formato 2026-W49 (para checklists semanais). */
export function isoWeek(ymd: string): string {
  const d = new Date(ymd + "T00:00:00Z");
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((d.getTime() - firstThu.getTime()) / 86400000 - 3 + ((firstThu.getUTCDay() + 6) % 7)) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
