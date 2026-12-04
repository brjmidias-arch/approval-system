export const dynamic = "force-dynamic";

import Sidebar from "@/components/os/Sidebar";
import { requireUser } from "@/lib/os/session";

export const metadata = { title: "BRJ OS · Sistema da agência" };

export default async function OsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-screen bg-[#0f0f0f] text-zinc-100">
      <Sidebar user={{ name: user.name, role: user.role }} />
      <main className="lg:pl-60">
        <div className="mx-auto max-w-[1400px] px-4 py-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}
