import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NumbersTable } from "@/components/NumbersTable";
import { ReportCard } from "@/components/ReportCard";
import { chatDetails, chatTitle, length } from "@/lib/chat-report";
import { callAs } from "@/lib/db";
import { HIDDEN } from "@/lib/site";
import type { CountryDay, MatchChat, MatchDay, Report, VisitDay } from "@/lib/types";
import { requireVisitor } from "@/lib/visitor";

export const metadata = HIDDEN;

const countryName = new Intl.DisplayNames("en", { type: "region" });

type Search = Promise<{ chats?: string | string[] }>;

export default function AdminPage({ searchParams }: { searchParams: Search }) {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <Reports search={searchParams} />
    </Suspense>
  );
}

async function Reports({ search }: { search: Search }) {
  const { id, status } = await requireVisitor();
  if (!status.is_admin) notFound();
  const wanted = String((await search).chats ?? "").trim();
  const [reports, feedback, visits, countries, matches, chats] = await Promise.all([
    callAs<Report[]>(id, "open_reports"),
    callAs<{ id: number; author_name: string; body: string }[]>(id, "recent_feedback"),
    callAs<VisitDay[]>(id, "recent_visits"),
    callAs<CountryDay[]>(id, "recent_countries"),
    callAs<MatchDay[]>(id, "recent_matches"),
    callAs<MatchChat[]>(id, "search_chats", wanted),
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
      <section aria-labelledby="chats">
        <h2 id="chats" className="mt-12 text-3xl font-semibold">
          Chats
        </h2>
        <form action="#chats" className="mt-4 flex gap-2">
          <input
            key={wanted}
            type="search"
            name="chats"
            defaultValue={wanted}
            aria-label="Search by name or words"
            placeholder="Name or words"
            maxLength={100}
            className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-paper px-3"
          />
          <button className="h-11 rounded-lg bg-night px-5 font-semibold text-white hover:bg-night-soft">Search</button>
        </form>
        {chats.length === 0 && <p className="mt-6 text-muted">{wanted ? "Nothing found." : "None yet."}</p>}
        <ul className="mt-4 flex flex-col gap-3">
          {chats.map((chat) => (
            <li key={chat.id} className="rounded-xl bg-paper p-4">
              <details open={wanted !== "" && chats.length === 1}>
                <summary className="cursor-pointer break-words">
                  <span className="font-semibold">{chatTitle(chat)}</span>{" "}
                  <span className="text-muted">
                    {chatDetails(chat)}, {chat.messages.length === 1 ? "1 message" : `${chat.messages.length} messages`}
                  </span>
                </summary>
                <ol className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto">
                  {chat.messages.map((message) => (
                    <li key={message.id} dir="auto" className="break-words whitespace-pre-wrap">
                      <span className="font-semibold">{message.author_name}</span> {message.body}
                    </li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      </section>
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
      <NumbersTable
        title="Visitors"
        empty="Nobody yet."
        columns={["Day", "From", "Visited", "Entered", "Joined a group", "Got matched", "Wrote"]}
        rows={visits.map((row) => [
          row.day,
          row.from_meta ? "Instagram/Facebook" : "Elsewhere",
          row.visits,
          row.entered,
          row.joined,
          row.matched,
          row.wrote,
        ])}
      />
      <NumbersTable
        title="Instagram/Facebook by country"
        empty="Nobody yet."
        columns={["Day", "Country", "Visited", "Entered", "Joined a group", "Got matched", "Wrote", "Came back"]}
        rows={countries.map((row) => [
          row.day,
          countryName.of(row.country) ?? row.country,
          row.visits,
          row.entered,
          row.joined,
          row.matched,
          row.wrote,
          row.came_back,
        ])}
      />
      <NumbersTable
        title="1-on-1 chats"
        empty="None yet."
        columns={["Day", "By", "Chats", "Typical length", "Longest", "Messages", "Both wrote"]}
        rows={matches.map((row) => [
          row.day,
          row.mode === "voice" ? "Voice" : "Text",
          row.chats,
          length(row.typical_seconds),
          length(row.longest_seconds),
          row.messages,
          row.both_wrote,
        ])}
      />
    </main>
  );
}
