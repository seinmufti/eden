import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AdminNav } from "@/components/AdminNav";
import { KeepFresh } from "@/components/KeepFresh";
import { activeChats, openReports } from "@/lib/admin";
import { HIDDEN } from "@/lib/site";

export const metadata = HIDDEN;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Shell>{children}</Shell>
    </Suspense>
  );
}

async function Shell({ children }: { children: ReactNode }) {
  const [active, reports] = await Promise.all([activeChats(), openReports()]);
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <KeepFresh />
      <header className="bg-night text-white md:sticky md:top-0 md:flex md:h-svh md:w-56 md:shrink-0 md:flex-col">
        <div className="flex items-baseline justify-between px-5 pt-4 md:flex-col md:gap-1 md:pb-2">
          <p className="text-xl font-bold">Stroll admin</p>
          <Link href="/" className="text-sm text-white/75 hover:text-white hover:underline">
            Back to Stroll
          </Link>
        </div>
        <AdminNav active={active.length} reports={reports.length} />
      </header>
      <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 md:p-6">{children}</main>
    </div>
  );
}
