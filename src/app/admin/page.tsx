import Link from "next/link";
import { NumbersTable } from "@/components/NumbersTable";
import { activeChats, openReports, requireAdmin } from "@/lib/admin";
import { length } from "@/lib/chat-report";
import { callAs } from "@/lib/db";
import type { CountryDay, MatchDay, VisitDay } from "@/lib/types";

const countryName = new Intl.DisplayNames("en", { type: "region" });

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function OverviewPage() {
  const id = await requireAdmin();
  const [active, reports, online, visits, countries, matches] = await Promise.all([
    activeChats(),
    openReports(),
    callAs<string>(id, "online_count"),
    callAs<VisitDay[]>(id, "recent_visits"),
    callAs<CountryDay[]>(id, "recent_countries"),
    callAs<MatchDay[]>(id, "recent_matches"),
  ]);
  // The days are counted in the same time zone.
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Baghdad" });
  const sum = <T extends { day: string }>(rows: T[], count: (row: T) => number) =>
    rows.filter(({ day }) => day === today).reduce((total, row) => total + count(row), 0);
  const tiles = [
    { name: "Online now", value: Number(online) },
    { name: "Active chats", value: active.length, href: "/admin/active" },
    { name: "Open reports", value: reports.length, href: "/admin/reports" },
    { name: "Visits today", value: sum(visits, (row) => row.visits) },
    { name: "Entered today", value: sum(visits, (row) => row.entered) },
    { name: "Finished chats today", value: sum(matches, (row) => row.chats), href: "/admin/archive" },
  ] as const;

  return (
    <>
      <h1 className="text-2xl font-bold">Overview</h1>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile) => (
          <div key={tile.name} className="relative flex flex-col gap-1 rounded-lg border border-curb bg-paper p-4 has-[a:hover]:border-line">
            <dt className="text-sm text-muted">
              {"href" in tile ? (
                <Link href={tile.href} className="after:absolute after:inset-0">
                  {tile.name}
                </Link>
              ) : (
                tile.name
              )}
            </dt>
            <dd className="text-3xl font-bold tabular-nums">{tile.value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-4 2xl:grid-cols-2">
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
      </div>
    </>
  );
}
