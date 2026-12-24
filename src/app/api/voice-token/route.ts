import { missingEnv } from "@/lib/env";
import { createVoicePass, voiceIsSetUp } from "@/lib/livekit";
import { createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (missingEnv().length || !voiceIsSetUp()) return fail("Voice isn't set up yet.", 503);
  const body = await request.json().catch(() => null);
  if (typeof body?.room !== "string") return fail("That room doesn't exist.", 400);

  const supabase = await createClient();
  const { data: access, error } = await supabase.rpc("voice_access", { p_room: body.room });
  if (error || !access) return fail("You can't join this voice chat.", 403);

  const pass = await createVoicePass(body.room, { id: access.user_id, nickname: access.nickname });
  if (!pass) return fail("Voice is full here. Try again when someone leaves.", 409);
  return Response.json(pass);
}
