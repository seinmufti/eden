import { callAs } from "@/lib/db";
import { chatReportIsSetUp, emailChats } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import type { MatchChat } from "@/lib/types";

/**
 * Emails the chat report and deletes old chat. Vercel calls this daily (see vercel.json),
 * and visits to the front page delete old chat too. Harmless if anyone else calls it:
 * the database hands out one report a day.
 */
export async function GET() {
  if (missingEnv().length) return new Response(null, { status: 503 });
  if (chatReportIsSetUp()) {
    const chats = await callAs<MatchChat[] | null>(null, "take_chat_report");
    if (chats?.length) {
      try {
        await emailChats(chats);
      } catch (error) {
        console.error("The chat report wasn't sent:", error);
        await callAs(null, "return_chat_report", chats.map(({ id }) => id));
      }
    }
  }
  await callAs(null, "clean_up_if_due");
  return new Response(null, { status: 204 });
}
