"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import type { Report } from "@/lib/types";

export function ReportCard({ report }: { report: Report }) {
  const router = useRouter();
  const [days, setDays] = useState("7");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function resolve(body: object) {
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch(`${BASE_PATH}/api/moderate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report: report.id, ...body }),
      });
      const result = await response.json();
      if (!response.ok || result.warning) {
        setNotice(result.error ?? result.warning);
        setBusy(response.ok);
        return;
      }
      router.refresh();
    } catch {
      setNotice("That didn't go through. Check your connection and try again.");
      setBusy(false);
    }
  }

  function ban(event: FormEvent) {
    event.preventDefault();
    void resolve({ action: "ban", days: days === "forever" ? null : Number(days), reason });
  }

  return (
    <article className="flex flex-col gap-4 py-8">
      <div>
        <h2 className="font-display text-2xl font-semibold break-words">{report.reported_name}</h2>
        <p className="text-mist">
          {report.room_label}, reported by {report.reporter_name} on{" "}
          <time dateTime={report.created_at}>
            {new Date(report.created_at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC
          </time>
        </p>
        <p className="text-mist">
          Reported by {report.reporters} {report.reporters === 1 ? "person" : "people"} in total. Past bans: {report.past_bans}.
        </p>
      </div>
      <p className="break-words whitespace-pre-wrap">{report.reason}</p>
      <details>
        <summary className="cursor-pointer font-semibold">Messages before the report ({report.evidence.length})</summary>
        <ol className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto rounded-lg bg-bed p-4">
          {report.evidence.map((message) => (
            <li key={message.id} className="break-words whitespace-pre-wrap">
              <span className={message.user_id === report.reported_id ? "font-semibold text-bloom" : "font-semibold"}>
                {message.author_name}
              </span>{" "}
              {message.body}
            </li>
          ))}
        </ol>
      </details>
      <form onSubmit={ban} className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          Reason (they will see this)
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={300}
            className="h-11 rounded-lg border border-edge bg-bed px-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          Ban for
          <select value={days} onChange={(event) => setDays(event.target.value)} className="h-11 rounded-lg border border-edge bg-bed px-3">
            <option value="1">1 day</option>
            <option value="7">7 days</option>
            <option value="30">30 days</option>
            <option value="forever">Permanently</option>
          </select>
        </label>
        <button disabled={busy || !report.reported_id} className="h-11 rounded-lg bg-bloom px-5 font-semibold text-soil hover:bg-bloom-bright disabled:opacity-60">
          Ban
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => resolve({ action: "dismiss" })}
          className="h-11 rounded-lg border border-edge px-5 font-semibold hover:bg-edge disabled:opacity-60"
        >
          Dismiss
        </button>
      </form>
      {notice && (
        <p role="alert" className="text-bloom">
          {notice}
        </p>
      )}
    </article>
  );
}
