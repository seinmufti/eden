"use client";

import type { ReactNode } from "react";
import { useNews } from "./AdminNews";
import { Empty } from "./Panel";

/** The active chats as they were at `at`. Ones that have ended since go away, as they're in the archive then. */
export function ActiveChats({ at, chats }: { at: number; chats: { id: string; panel: ReactNode }[] }) {
  const news = useNews();
  const going = chats.filter(({ id }) => news.at < at || id in news.chats);
  if (going.length === 0)
    return (
      <div className="rounded-lg border border-curb bg-paper">
        <Empty>Nobody is chatting right now.</Empty>
      </div>
    );
  return <div className="grid items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">{going.map(({ panel }) => panel)}</div>;
}
