import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReportCard } from "@/components/ReportCard";
import type { Report } from "@/lib/types";
import { requireVisitor } from "@/lib/visitor";

export default function AdminPage() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Reports />
    </Suspense>
  );
}

async function Reports() {
  const { supabase, status } = await requireVisitor();
  if (!status.is_admin) notFound();
  const { data, error } = await supabase.rpc("open_reports");
  if (error) throw new Error(`Loading reports failed: ${error.message}`);
  const reports = data as Report[];

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/" className="text-mist hover:underline">
        Back to Eden
      </Link>
      <h1 className="mt-4 font-display text-4xl font-semibold">Reports</h1>
      {reports.length === 0 ? (
        <p className="mt-6 text-mist">Nothing to review.</p>
      ) : (
        <div className="divide-y divide-edge">
          {reports.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
        </div>
      )}
    </main>
  );
}
