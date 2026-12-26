import Link from "next/link";
import { Empty, Panel } from "@/components/Panel";
import { Transcript } from "@/components/Transcript";
import { requireAdmin } from "@/lib/admin";
import { chatTitle, length, when } from "@/lib/chat-report";
import { callAs } from "@/lib/db";
import type { MatchChat } from "@/lib/types";

/** How many chats past_chats gives at a time. */
const PAGE = 50;

/** The page before stays up until this one is ready. */
export const instant = false;

export default async function ArchivePage({ searchParams }: PageProps<"/admin/archive">) {
  const id = await requireAdmin();
  const search = await searchParams;
  const before = Date.parse(String(search.before)) ? String(search.before) : undefined;
  const chats = await callAs<MatchChat[]>(id, "past_chats", before ?? null);
  const open = chats.find((chat) => chat.id === search.chat);

  return (
    <>
      <h1 className="text-2xl font-bold">Archive</h1>
      <div className={`grid items-start gap-4 ${open ? "xl:grid-cols-[minmax(0,1fr)_26rem]" : ""}`}>
        {open && (
          <div className="min-w-0 xl:sticky xl:top-6 xl:order-last">
            <Panel title={chatTitle(open)}>
              <Transcript key={open.id} chat={open} />
            </Panel>
          </div>
        )}
        <Panel title="Chats">
          {chats.length === 0 ? (
            <Empty>{before ? "Nothing older." : "None yet."}</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
                <thead className="text-muted">
                  <tr>
                    {["People", "By", "Started", "Length", "Messages"].map((column) => (
                      <th key={column} scope="col" className="px-4 py-2 font-semibold">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-curb">
                  {chats.map((chat) => (
                    <tr key={chat.id} className={`relative hover:bg-pavement ${chat === open ? "bg-pavement" : ""}`}>
                      <td className="px-4 py-2">
                        <Link
                          href={{ query: { ...(before && { before }), chat: chat.id } }}
                          prefetch={false}
                          aria-current={chat === open || undefined}
                          className="font-semibold after:absolute after:inset-0"
                        >
                          {chatTitle(chat)}
                        </Link>
                      </td>
                      <td className="px-4 py-2">{chat.mode === "voice" ? "Voice" : "Text"}</td>
                      <td className="px-4 py-2">{when(chat.began_at)}</td>
                      <td className="px-4 py-2">{length(chat.seconds ?? 0)}</td>
                      <td className="px-4 py-2">{chat.messages.length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
      <nav aria-label="Archive pages" className="flex gap-6 font-semibold">
        {before && (
          <Link href="/admin/archive" className="hover:underline">
            Newest
          </Link>
        )}
        {chats.length === PAGE && (
          <Link href={{ query: { before: chats[PAGE - 1].began_at } }} className="hover:underline">
            Older
          </Link>
        )}
      </nav>
    </>
  );
}
