import { after } from "next/server";
import { callAs, raisedCode } from "@/lib/db";
import { emailFeedback } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import { readSession } from "@/lib/session";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Keeps the feedback, then emails it. If the email fails, it's still on the admin page. */
export async function POST(request: Request) {
  if (missingEnv().length) return fail("not_set_up", 503);
  const body = await request.json().catch(() => null);
  if (typeof body?.text !== "string") return fail("bad_message", 400);
  const id = await readSession();
  if (!id) return fail("not_active", 401);
  const text = body.text.trim();
  try {
    const name = await callAs<string>(id, "send_feedback", text);
    after(() => emailFeedback(name, text).catch((error) => console.error("Feedback not emailed:", error)));
    return Response.json({ sent: true });
  } catch (error) {
    const code = raisedCode(error);
    if (code) return fail(code, 400);
    console.error("Feedback failed:", error);
    return fail("server", 500);
  }
}
