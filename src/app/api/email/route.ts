import { randomInt, randomUUID } from "node:crypto";
import { hashAddress } from "@/lib/address";
import { callAs } from "@/lib/db";
import { emailIsSetUp, sendCode } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import { endSession, keyedHash, readSession, startSession } from "@/lib/session";
import { cleanUsername, USERNAME_RULE } from "@/lib/username";

const fail = (error: string, status: number) => Response.json({ error }, { status });
const hashCode = (email: string, code: string) => keyedHash("email-code", `${email}:${code}`);

function cleanEmail(input: unknown) {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]+$/.test(email) ? email : null;
}

/**
 * Registering and logging in are the same two steps: ask for a code, then send
 * it back. A new address is then asked for a username, with the same code.
 */
export async function POST(request: Request) {
  if (missingEnv().length || !emailIsSetUp()) return fail("Email log-in isn't set up yet.", 503);
  const body = await request.json().catch(() => null);
  const email = cleanEmail(body?.email);
  if (!email) return fail("That email address doesn't look right.", 400);
  const address = hashAddress(request);

  if (body.code === undefined) {
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const result = await callAs<string>(null, "start_email_code", email, hashCode(email, code), address);
    if (result === "slow_down") return fail("A code was sent recently. Wait a minute before asking for another.", 429);
    if (result === "busy") return fail("Too many codes were sent today. Come in as a guest and try again tomorrow.", 429);
    try {
      await sendCode(email, code);
    } catch (error) {
      console.error("Code not sent:", error);
      return fail("We couldn't send the email. Check the address, or come in as a guest.", 502);
    }
    return Response.json({ sent: true });
  }

  const code = String(body.code).replace(/\s/g, "");
  const current = await readSession();
  let username: string | null = null;
  if (body.username !== undefined) {
    username = cleanUsername(body.username);
    if (!username) return fail(USERNAME_RULE, 400);
    // Guests confirmed their age on the way in; newcomers still have to.
    const alreadyIn = current && (await callAs(current, "my_status"));
    if (body.ageConfirmed !== true && !alreadyIn) return fail("You need to be 18 or older to use Stroll.", 400);
  }
  const { result, user, guest } = await callAs<{ result: string; user?: string; guest?: boolean }>(
    null, "finish_email", email, hashCode(email, code), current, randomUUID(), username, address,
  );
  if (result === "wrong") return fail("That code is wrong or has expired.", 400);
  if (result === "banned") return fail("You're banned from Stroll right now.", 403);
  if (result === "taken") return fail("That username is taken. Try another.", 409);
  if (result === "busy") return fail("A lot of people are arriving at once. Try again in a minute.", 429);
  if (result === "new") return Response.json({ needsUsername: true, guest });
  await startSession(user!);
  return Response.json({ done: true });
}

/** Logs out. */
export async function DELETE() {
  await endSession();
  return Response.json({ done: true });
}
