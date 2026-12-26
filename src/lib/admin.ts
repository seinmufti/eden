import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { callAs } from "./db";
import type { AdminNews, MatchChat, Report } from "./types";
import { requireVisitor } from "./visitor";

/** For admin pages: anyone else is told there's no such page. */
export const requireAdmin = cache(async () => {
  const { id, status } = await requireVisitor();
  if (!status.is_admin) notFound();
  return id;
});

// The menu counts these, and their own pages list them.
export const activeChats = cache(async () => callAs<MatchChat[]>(await requireAdmin(), "active_chats"));
export const openReports = cache(async () => callAs<Report[]>(await requireAdmin(), "open_reports"));

/** What's going on, in numbers, so an open admin page can say when there's something new. */
export const newsFrom = (at: number, chats: MatchChat[], reports: Report[]): AdminNews => ({
  at,
  chats: Object.fromEntries(chats.map((chat) => [chat.id, chat.messages.length])),
  reports: reports.map((report) => report.id),
});

export const currentNews = cache(async () => {
  await requireAdmin();
  const at = Date.now(); // Before asking, so nothing that comes in meanwhile counts as seen.
  const [chats, reports] = await Promise.all([activeChats(), openReports()]);
  return newsFrom(at, chats, reports);
});
