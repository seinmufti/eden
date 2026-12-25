import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReportCard } from "@/components/ReportCard";
import { callAs } from "@/lib/db";
import type { Report, VisitDay } from "@/lib/types";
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
  const [reports, feedback, visits] = await Promise.all([
    callAs<Report[]>(id, "open_reports"),
    callAs<{ id: number; author_name: string; body: string }[]>(id, "recent_feedback"),
    callAs<VisitDay[]>(id, "recent_visits"),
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
      <h2 className="mt-12 text-3xl font-semibold">Visitors</h2>
      {visits.length === 0 ? (
        <p className="mt-6 text-muted">Nobody yet.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left whitespace-nowrap tabular-nums">
            <thead className="text-sm text-muted">
              <tr>
                {["Day", "From", "Visited", "Entered", "Joined a group", "Got matched", "Wrote"].map((title) => (
                  <th key={title} scope="col" className="py-2 pr-4 font-semibold">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-curb">
              {visits.map((row) => (
                <tr key={`${row.day} ${row.from_meta}`}>
                  {[row.day, row.from_meta ? "Instagram/Facebook" : "Elsewhere", row.visits, row.entered, row.joined, row.matched, row.wrote].map(
                    (value, index) => (
                      <td key={index} className="py-2 pr-4">
                        {value}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
