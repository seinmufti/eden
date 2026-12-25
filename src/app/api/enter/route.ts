import { randomUUID } from "node:crypto";
import { hashAddress } from "@/lib/address";
import { callAs } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { cleanNickname } from "@/lib/nickname";
import { readSession, startSession } from "@/lib/session";

const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (missingEnv().length) return fail("Stroll isn't set up yet.", 503);

  const body = await request.json().catch(() => null);
  if (body?.ageConfirmed !== true) return fail("You need to be 18 or older to use Stroll.", 400);
  const nickname = cleanNickname(body.nickname);
  if (!nickname) return fail("Pick a nickname between 2 and 24 characters, with at least one letter or number.", 400);

  const id = (await readSession()) ?? randomUUID();
  const result = await callAs<string>(null, "enter_stroll", id, nickname, hashAddress(request));
  if (result === "banned") return fail("You're banned from Stroll right now.", 403);
  if (result === "taken") return fail("That name is, or looks like, someone's username. Try another.", 409);
  if (result === "slow_down") return fail("Too many new people came from your network. Try again in 10 minutes.", 429);
  if (result === "busy") return fail("A lot of people are arriving at once. Try again in a minute.", 429);
  await startSession(id);
  return Response.json({ nickname });
}
