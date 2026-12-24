import { callAs, raisedCode, wasBadInput } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { createVoicePass, voiceIsSetUp } from "@/lib/livekit";
import { readSession } from "@/lib/session";

const fail = (error: string, status: number) => Response.json({ error }, { status });

type Access = { user_id: string; nickname: string } | null;

export async function POST(request: Request) {
  if (missingEnv().length || !voiceIsSetUp()) return fail("Voice isn't set up yet.", 503);
  const body = await request.json().catch(() => null);
  if (typeof body?.room !== "string") return fail("That room doesn't exist.", 400);

  const access = await callAs<Access>(await readSession(), "voice_access", body.room).catch((error) => {
    if (raisedCode(error) || wasBadInput(error)) return null;
    throw error;
  });
  if (!access) return fail("You can't join this voice chat.", 403);

  const pass = await createVoicePass(body.room, { id: access.user_id, nickname: access.nickname });
  if (!pass) return fail("Voice is full here. Try again when someone leaves.", 409);
  return Response.json(pass);
}
