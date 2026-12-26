import { Empty } from "@/components/Panel";
import { ReportCard } from "@/components/ReportCard";
import { openReports } from "@/lib/admin";

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function ReportsPage() {
  const reports = await openReports();
  return (
    <>
      <h1 className="text-2xl font-bold">Reports</h1>
      {reports.length === 0 && (
        <div className="rounded-lg border border-curb bg-paper">
          <Empty>Nothing to review.</Empty>
        </div>
      )}
      {reports.map((report) => (
        <ReportCard key={report.id} report={report} />
      ))}
    </>
  );
}
