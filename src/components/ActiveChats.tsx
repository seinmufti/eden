"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { chatTitle, when } from "@/lib/chat-report";
import type { MatchChat } from "@/lib/types";
import { useNews } from "./AdminNews";
import { Empty, Panel } from "./Panel";
import { Transcript } from "./Transcript";

/** The chats that were active at `at`. New messages show up inside each one, but the page
 * keeps its shape: new chats wait for the popup, and ended ones hold their place until then. */
export function ActiveChats({ at, chats }: { at: number; chats: MatchChat[] }) {
  const { news, showing } = useNews();
  // What each one said last, for after it ends.
  const [known, setKnown] = useState<{ at: number; chats: ReadonlyMap<string, MatchChat> }>({ at: 0, chats: new Map() });
  if (known.at !== news.at) setKnown({ at: news.at, chats: new Map([...known.chats, ...news.chats.map((chat) => [chat.id, chat] as const)]) });

  useEffect(() => showing(chats), [chats, showing]);

  if (chats.length === 0)
    return (
      <div className="rounded-lg border border-curb bg-paper">
        <Empty>Nobody is chatting right now.</Empty>
      </div>
    );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {chats.map((chat) => {
        const older = news.at < at;
        const going = older || news.chats.some(({ id }) => id === chat.id);
        const latest = (!older && known.chats.get(chat.id)) || chat;
        return (
          <Panel key={chat.id} title={chatTitle(chat)}>
            <p className="truncate border-b border-curb px-4 py-2 text-sm text-muted">
              {going ? (
                `${chat.mode === "voice" ? "Voice" : "Text"}, since ${when(chat.began_at)}`
              ) : (
                <>
                  Conversation ended, now in the{" "}
                  <Link href="/admin/archive" className="underline">
                    archive
                  </Link>
                </>
              )}
            </p>
            {/* Every card is the same size, however much is written. */}
            <div className="h-[28rem]">
              <Transcript chat={latest} />
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
