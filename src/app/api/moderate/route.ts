import { callAs, raisedCode } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { explain } from "@/lib/errors";
import { removeFromVoice } from "@/lib/livekit";
import { readSession } from "@/lib/session";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** The database functions check that the caller is an admin. */
export async function POST(request: Request) {
  if (missingEnv().length) return fail("Stroll isn't set up yet.", 503);
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.report)) return fail("Unknown report.", 400);
  const id = await readSession();

  let banned: string;
  try {
    if (body.action === "dismiss") {
      await callAs(id, "dismiss_report", body.report);
      return Response.json({});
    }
    // Null means permanent, so it has to be sent on purpose.
    if (body.action !== "ban" || !(body.days === null || Number.isInteger(body.days))) {
      return fail("Unknown action.", 400);
    }
    banned = await callAs(id, "ban_from_report", body.report, body.days, String(body.reason ?? ""));
  } catch (error) {
    const code = raisedCode(error);
    if (!code) throw error;
    return fail(explain(code), 400);
  }

  try {
    await removeFromVoice(banned);
  } catch (cause) {
    console.error("Banned, but still in voice:", cause);
    return Response.json({ warning: "They're banned, but may still be in a voice chat they had open." });
  }
  return Response.json({});
}
