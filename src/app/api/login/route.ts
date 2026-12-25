import { hashAddress } from "@/lib/address";
import { callAs } from "@/lib/db";
import { emailIsSetUp } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import { checkPassword } from "@/lib/password";
import { keyedHash, startSession } from "@/lib/session";
import { PASSWORD_MAX } from "@/lib/username";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/** Logs in with a username or email, and a password. */
export async function POST(request: Request) {
  if (missingEnv().length || !emailIsSetUp()) return fail("Accounts aren't set up yet.", 503);
  const body = await request.json().catch(() => null);
  if (typeof body?.login !== "string" || typeof body.password !== "string") return fail("Fill in both boxes.", 400);
  const login = body.login.trim().toLowerCase();
  if (!login || login.length > 254 || login.includes("\0") || body.password.length > PASSWORD_MAX)
    return fail("Wrong username, email or password.", 400);

  const loginHash = keyedHash("login", login);
  const address = hashAddress(request);
  const { result, user, password_hash } = await callAs<{ result: string; user?: string; password_hash?: string }>(
    null, "start_login", login, loginHash, address,
  );
  if (result === "slow_down") return fail("Too many tries. Wait 15 minutes, or reset your password.", 429);
  if (!(await checkPassword(body.password, password_hash)) || !user) return fail("Wrong username, email or password.", 400);
  await callAs(null, "finish_login", loginHash, address);
  await startSession(user);
  return Response.json({ done: true });
}
