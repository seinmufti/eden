import { newsFrom } from "@/lib/admin";
import { callAs, raisedCode } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { readSession } from "@/lib/session";
import type { MatchChat, Report } from "@/lib/types";

/** For AdminNews, which asks every few seconds. */
export async function GET() {
  if (missingEnv().length) return new Response(null, { status: 503 });
  const id = await readSession();
  const at = Date.now();
  try {
    const [chats, reports] = await Promise.all([callAs<MatchChat[]>(id, "active_chats"), callAs<Report[]>(id, "open_reports")]);
    return Response.json(newsFrom(at, chats, reports));
  } catch (error) {
    if (raisedCode(error)) return new Response(null, { status: 403 });
    throw error;
  }
}
