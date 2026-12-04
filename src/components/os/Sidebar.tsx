"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";

const NAV: { href: string; label: string; icon: string; admin?: boolean }[] = [
  { href: "/painel", label: "Painel", icon: "◎" },
  { href: "/orbita", label: "Órbita", icon: "◌" },
  { href: "/clientes", label: "Clientes", icon: "◍" },
  { href: "/resultados", label: "Resultados", icon: "↗" },
  { href: "/roteirizacao", label: "Roteirização", icon: "✎" },
  { href: "/esteira", label: "Esteira", icon: "▤" },
  { href: "/cs", label: "Sucesso do cliente", icon: "♥" },
  { href: "/equipe", label: "Equipe", icon: "◐" },
  { href: "/comercial", label: "Comercial", icon: "◆" },
  { href: "/anuncios", label: "Anúncios e CQC", icon: "▲" },
  { href: "/financeiro", label: "Financeiro", icon: "◈", admin: true },
  { href: "/admin", label: "Aprovação de conteúdo", icon: "✓" },
  { href: "/processos", label: "Processos", icon: "≡" },
  { href: "/config", label: "Configurações", icon: "⚙", admin: true },
];

export default function Sidebar({ user }: { user: { name: string; role: string } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((n) => !n.admin || user.role === "ADMIN");
  const nav = (
    <nav className="flex flex-col gap-0.5">
      {items.map((n) => {
        const active = path === n.href || (n.href !== "/admin" && path.startsWith(n.href + "/"));
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
              active ? "bg-violet-500/15 text-white" : "text-zinc-400 hover:bg-white/5 hover:text-white"
            }`}
          >
            <span className={`w-4 text-center ${active ? "text-violet-300" : "text-zinc-500"}`}>{n.icon}</span>
            {n.label}
          </Link>
        );
      })}
    </nav>
  );
  return (
    <>
      <div className="lg:hidden sticky top-0 z-30 flex h-12 items-center justify-between border-b border-white/10 bg-[#0f0f0f]/95 px-4 backdrop-blur">
        <span className="font-semibold text-white">brj <span className="text-zinc-500 font-normal">os</span></span>
        <button onClick={() => setOpen(!open)} className="os-btn-ghost py-1">Menu</button>
      </div>
      {open && <div className="lg:hidden fixed inset-0 z-40 bg-black/60" onClick={() => setOpen(false)} />}
      <aside
        className={`fixed z-50 inset-y-0 left-0 w-60 border-r border-white/10 bg-[#121212] p-4 flex flex-col transition-transform lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Link href="/painel" className="mb-6 px-3 block">
          <span className="text-lg font-bold text-white">brj</span> <span className="text-lg text-zinc-500">mídias</span>
          <div className="text-[11px] text-zinc-500">sistema operacional</div>
        </Link>
        {nav}
        <div className="mt-auto border-t border-white/10 pt-3 px-3 text-xs text-zinc-500">
          <div className="text-zinc-300">{user.name}</div>
          <button onClick={() => signOut({ callbackUrl: "/admin/login" })} className="mt-1 hover:text-white">
            Sair
          </button>
        </div>
      </aside>
    </>
  );
}
