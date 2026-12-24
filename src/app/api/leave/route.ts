import { missingEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

/** Called by a closing tab; see src/lib/leave.ts. */
export async function POST(request: Request) {
  if (missingEnv().length) return new Response(null, { status: 503 });
  const body = await request.json().catch(() => null);
  const supabase = await createClient();
  if (typeof body?.room === "string") await supabase.rpc("leave_room", { p_room: body.room });
  else if (body?.waiting === true) {
    const { data: room } = await supabase.rpc("stop_matching");
    if (room) await supabase.rpc("leave_room", { p_room: room });
  }
  return new Response(null, { status: 204 });
}
