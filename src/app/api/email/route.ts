import { randomInt, randomUUID } from "node:crypto";
import { hashAddress } from "@/lib/address";
import { callAs } from "@/lib/db";
import { emailIsSetUp, sendCode } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import { endSession, keyedHash, readSession, startSession } from "@/lib/session";
import { hashPassword, passwordFits } from "@/lib/password";
import { cleanUsername, PASSWORD_RULE, USERNAME_RULE } from "@/lib/username";

const fail = (error: string, status: number) => Response.json({ error }, { status });
const hashCode = (email: string, code: string) => keyedHash("email-code", `${email}:${code}`);

function cleanEmail(input: unknown) {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;".]+$/.test(email) ? email : null;
}

/**
 * Registering and resetting a password are the same steps: ask for a code, send
 * it back, then send it once more with a password, and a username if the address
 * is new.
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
    if (result === "slow_down") return fail("A code was sent recently. Wait a while before asking for another.", 429);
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
  const finish = (username: string | null, passwordHash: string | null) =>
    callAs<{ result: string; user?: string; guest?: boolean; username?: string }>(
      null, "finish_email", email, hashCode(email, code), current, randomUUID(), username, passwordHash, address,
    );
  // Look at the code first, because hashing a password is slow on purpose.
  let answer = await finish(null, null);
  if (body.password !== undefined && (answer.result === "new" || answer.result === "known")) {
    let username: string | null = null;
    if (answer.result === "new") {
      username = cleanUsername(body.username);
      if (!username) return fail(USERNAME_RULE, 400);
      // Guests confirmed their age on the way in; newcomers still have to.
      if (body.ageConfirmed !== true && !answer.guest) return fail("You need to be 18 or older to use Stroll.", 400);
    }
    if (!passwordFits(body.password)) return fail(PASSWORD_RULE, 400);
    answer = await finish(username, await hashPassword(body.password));
  }
  const { result, user, guest } = answer;
  if (result === "wrong") return fail("That code is wrong or has expired.", 400);
  if (result === "banned") return fail("You're banned from Stroll right now.", 403);
  if (result === "taken") return fail("That username is taken. Try another.", 409);
  if (result === "slow_down") return fail("Too many new people came from your network. Try again in 10 minutes.", 429);
  if (result === "busy") return fail("A lot of people are arriving at once. Try again in a minute.", 429);
  if (result === "new") return Response.json({ next: "account", guest });
  if (result === "known") return Response.json({ next: "password", username: answer.username });
  await startSession(user!);
  return Response.json({ done: true });
}

/** Logs out. */
export async function DELETE() {
  await endSession();
  return Response.json({ done: true });
}
