import Link from "next/link";
import { ArchiveRow } from "@/components/ArchiveRow";
import { Empty, Panel } from "@/components/Panel";
import { requireAdmin } from "@/lib/admin";
import { callAs } from "@/lib/db";
import type { MatchChat } from "@/lib/types";

/** How many chats past_chats gives at a time. */
const PAGE = 50;
const SORTS = ["newest", "longest", "shortest", "most", "fewest"] as const;
type Sort = (typeof SORTS)[number];

/** The columns, and the sorts that clicking each one goes through. */
const COLUMNS: { name: string; down?: Sort; up?: Sort }[] = [
  { name: "People" },
  { name: "By" },
  { name: "Started", down: "newest" },
  { name: "Length", down: "longest", up: "shortest" },
  { name: "Messages", down: "most", up: "fewest" },
];

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function ArchivePage({ searchParams }: PageProps<"/admin/archive">) {
  const id = await requireAdmin();
  const search = await searchParams;
  const sort = SORTS.find((name) => name === search.sort) ?? "newest";
  const page = Math.min(Math.max(Math.trunc(Number(search.page)) || 1, 1), 10_000);
  // Later pages carry on from the first one, whatever has ended in the meantime.
  const until = page > 1 && Date.parse(String(search.until)) ? String(search.until) : new Date().toISOString();
  const chats = await callAs<MatchChat[]>(id, "past_chats", sort, until, page);
  const at = (number: number) => ({ ...(sort !== "newest" && { sort }), ...(number > 1 && { page: number, until }) });

  return (
    <>
      <h1 className="text-2xl font-bold">Archive</h1>
      <Panel title="Chats">
        {chats.length === 0 ? (
          <Empty>{page > 1 ? "Nothing more." : "None yet."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
              <thead className="text-muted">
                <tr>
                  {COLUMNS.map(({ name, down, up }) => {
                    const order = sort === down ? "descending" : sort === up ? "ascending" : undefined;
                    const next = sort === down && up ? up : down;
                    return (
                      <th key={name} scope="col" aria-sort={order} className="px-4 py-2 font-semibold">
                        {next ? (
                          <Link
                            href={{ pathname: "/admin/archive", query: next === "newest" ? {} : { sort: next } }}
                            className={`hover:underline ${order ? "text-ink" : ""}`}
                          >
                            {name} <span aria-hidden>{order ? (order === "ascending" ? "↑" : "↓") : "↕"}</span>
                          </Link>
                        ) : (
                          name
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-curb">
                {chats.map((chat) => (
                  <ArchiveRow key={chat.id} chat={chat} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <nav aria-label="Archive pages" className="flex gap-6 font-semibold">
        {page > 1 && (
          <Link href={{ pathname: "/admin/archive", query: at(page - 1) }} className="hover:underline">
            Previous
          </Link>
        )}
        {chats.length === PAGE && (
          <Link href={{ pathname: "/admin/archive", query: at(page + 1) }} className="hover:underline">
            Next
          </Link>
        )}
      </nav>
    </>
  );
}
