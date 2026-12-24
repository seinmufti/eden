import { randomUUID } from "node:crypto";
import { callAs } from "@/lib/db";
import { missingEnv } from "@/lib/env";
import { cleanNickname } from "@/lib/nickname";
import { keyedHash, readSession, startSession } from "@/lib/session";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Off unless ADDRESS_BANS=on. Vercel sets this header, and it is the visitor's
 * own address even though Eden is reached through the Nordlys site. If hosting
 * changes, check that again: banning a shared address would lock out everyone.
 */
function hashAddress(request: Request) {
  if (process.env.ADDRESS_BANS !== "on") return null;
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return address ? keyedHash("address", address) : null;
}

export async function POST(request: Request) {
  if (missingEnv().length) return fail("Eden isn't set up yet.", 503);

  const body = await request.json().catch(() => null);
  if (body?.ageConfirmed !== true) return fail("You need to be 18 or older to use Eden.", 400);
  const nickname = cleanNickname(body.nickname);
  if (!nickname) return fail("Pick a nickname between 2 and 24 characters, with at least one letter or number.", 400);

  const id = (await readSession()) ?? randomUUID();
  const result = await callAs<string>(null, "enter_eden", id, nickname, hashAddress(request));
  if (result === "banned") return fail("You're banned from Eden right now.", 403);
  if (result === "busy") return fail("A lot of people are arriving at once. Try again in a minute.", 429);
  await startSession(id);
  return Response.json({ nickname });
}
