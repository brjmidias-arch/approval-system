import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions, type SessionUser } from "@/lib/auth";

/** Usuário logado (server). Redireciona para o login se não houver sessão. */
export async function requireUser(role?: "ADMIN"): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  const u = session?.user as Partial<SessionUser> | undefined;
  if (!u?.id) redirect("/admin/login");
  const user: SessionUser = {
    id: u.id!,
    email: u.email ?? "",
    name: u.name ?? "",
    role: (u.role ?? "ADMIN") as SessionUser["role"],
    teamMemberId: u.teamMemberId ?? null,
  };
  if (role === "ADMIN" && user.role !== "ADMIN") redirect("/painel");
  return user;
}

/** Para server actions: lança erro em vez de redirecionar. */
export async function actionUser(role?: "ADMIN"): Promise<SessionUser> {
  const session = await getServerSession(authOptions);
  const u = session?.user as Partial<SessionUser> | undefined;
  if (!u?.id) throw new Error("Sessão expirada. Faça login de novo.");
  const user: SessionUser = {
    id: u.id!,
    email: u.email ?? "",
    name: u.name ?? "",
    role: (u.role ?? "ADMIN") as SessionUser["role"],
    teamMemberId: u.teamMemberId ?? null,
  };
  if (role === "ADMIN" && user.role !== "ADMIN") throw new Error("Sem permissão.");
  return user;
}
