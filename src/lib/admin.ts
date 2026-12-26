import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { callAs } from "./db";
import type { MatchChat, Report } from "./types";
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
