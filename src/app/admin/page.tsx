import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReportCard } from "@/components/ReportCard";
import { callAs } from "@/lib/db";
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
  const { id, status } = await requireVisitor();
  if (!status.is_admin) notFound();
  const [reports, feedback] = await Promise.all([
    callAs<Report[]>(id, "open_reports"),
    callAs<{ id: number; author_name: string; body: string }[]>(id, "recent_feedback"),
  ]);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12">
      <Link href="/" className="text-muted hover:underline">
        Back to Stroll
      </Link>
      <h1 className="mt-4 text-4xl font-semibold">Reports</h1>
      {reports.length === 0 ? (
        <p className="mt-6 text-muted">Nothing to review.</p>
      ) : (
        <div className="divide-y divide-curb">
          {reports.map((report) => (
            <ReportCard key={report.id} report={report} />
          ))}
        </div>
      )}
      <h2 className="mt-12 text-3xl font-semibold">Feedback</h2>
      {feedback.length === 0 && <p className="mt-6 text-muted">Nothing yet.</p>}
      <ul className="mt-4 flex flex-col gap-3">
        {feedback.map((item) => (
          <li key={item.id} className="rounded-xl bg-paper p-4">
            <p className="font-semibold">{item.author_name}</p>
            <p dir="auto" className="break-words whitespace-pre-wrap">
              {item.body}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
