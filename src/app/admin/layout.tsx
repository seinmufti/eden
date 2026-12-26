import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AdminNav } from "@/components/AdminNav";
import { AdminNews } from "@/components/AdminNews";
import { currentNews } from "@/lib/admin";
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
  const news = await currentNews();
  return (
    <AdminNews initial={news}>
      <div className="flex flex-1 flex-col md:flex-row">
        <header className="bg-night text-white md:sticky md:top-0 md:flex md:h-svh md:w-56 md:shrink-0 md:flex-col">
          <div className="flex items-baseline justify-between px-5 pt-4 md:flex-col md:gap-1 md:pb-2">
            <p className="text-xl font-bold">Stroll admin</p>
            <Link href="/" className="text-sm text-white/75 hover:text-white hover:underline">
              Back to Stroll
            </Link>
          </div>
          <AdminNav />
        </header>
        <main className="flex min-w-0 flex-1 flex-col gap-4 p-4 pb-20 md:p-6 md:pb-20">{children}</main>
      </div>
    </AdminNews>
  );
}
