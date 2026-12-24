import { missingEnv } from "@/lib/env";
import { explain } from "@/lib/errors";
import { removeFromVoice } from "@/lib/livekit";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** The database functions check that the caller is an admin. */
export async function POST(request: Request) {
  if (missingEnv().length) return fail("Eden isn't set up yet.", 503);
  const body = await request.json().catch(() => null);
  if (!Number.isInteger(body?.report)) return fail("Unknown report.", 400);
  const supabase = await createClient();

  if (body.action === "dismiss") {
    const { error } = await supabase.rpc("dismiss_report", { p_report: body.report });
    return error ? fail(explain(error), 400) : Response.json({});
  }
  // Null means permanent, so it has to be sent on purpose.
  if (body.action !== "ban" || !(body.days === null || Number.isInteger(body.days))) {
    return fail("Unknown action.", 400);
  }
  const { data: banned, error } = await supabase.rpc("ban_from_report", {
    p_report: body.report,
    p_days: body.days,
    p_reason: String(body.reason ?? ""),
  });
  if (error) return fail(explain(error), 400);

  try {
    await removeFromVoice(banned);
  } catch (cause) {
    console.error("Banned, but still in voice:", cause);
    return Response.json({ warning: "They're banned, but may still be in a voice chat they had open." });
  }
  return Response.json({});
}
