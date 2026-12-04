import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// Sem login mestre configurado o sistema ainda sobe (ex.: prévias da Vercel); só o login mestre fica desligado.
if ((!ADMIN_USERNAME || !ADMIN_PASSWORD) && process.env.NODE_ENV === "production" && process.env.VERCEL_ENV === "production") {
  console.error("ADMIN_USERNAME e ADMIN_PASSWORD devem ser definidos nas variáveis de ambiente");
}

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: "ADMIN" | "TEAM";
  teamMemberId: string | null;
};

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Usuário", type: "text" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        // Login mestre (variáveis de ambiente) = Bruno, acesso total.
        if (ADMIN_USERNAME && ADMIN_PASSWORD && credentials.email === ADMIN_USERNAME && credentials.password === ADMIN_PASSWORD) {
          return { id: "1", email: ADMIN_USERNAME, name: "Bruno", role: "ADMIN", teamMemberId: null };
        }

        // Login individual da equipe (BRJ OS): tabela User com senha em bcrypt.
        try {
          const user = await prisma.user.findUnique({ where: { email: credentials.email.trim().toLowerCase() }, include: { teamMember: { select: { active: true } } } });
          // quem saiu da equipe (pessoa inativa) não entra mais
          if (user && user.teamMember?.active !== false && (await bcrypt.compare(credentials.password, user.password))) {
            return {
              id: user.id,
              email: user.email,
              name: user.name,
              role: user.role === "ADMIN" ? "ADMIN" : "TEAM",
              teamMemberId: user.teamMemberId,
            };
          }
        } catch (e) {
          console.error("[auth] erro ao validar usuário", e);
        }
        return null;
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/admin/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as unknown as SessionUser;
        token.id = u.id;
        token.role = u.role;
        token.teamMemberId = u.teamMemberId;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        const su = session.user as Partial<SessionUser>;
        su.id = token.id as string;
        su.role = ((token.role as string) ?? "ADMIN") as SessionUser["role"];
        su.teamMemberId = (token.teamMemberId as string | null) ?? null;
      }
      return session;
    },
  },
  secret: process.env.NEXTAUTH_SECRET,
};
