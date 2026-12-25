import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { BASE_PATH } from "./base-path";
import { callAs } from "./db";
import { visitEntered } from "./visit";

const COOKIE = "stroll_session";
const YEAR = 60 * 60 * 24 * 365;

export const keyedHash = (purpose: string, value: string) =>
  createHmac("sha256", process.env.SESSION_SECRET!).update(`${purpose}:${value}`).digest("base64url");

/** What the database knows this browser's session by. */
async function savedHash() {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? keyedHash("session", token) : null;
}

/** The signed-in person's id, or null. Asks the database, so a session can be cancelled. */
export async function readSession() {
  const hash = await savedHash();
  return hash && callAs<string | null>(null, "session_user_id", hash);
}

export async function startSession(id: string) {
  const token = randomBytes(32).toString("base64url");
  await callAs(null, "start_session", id, keyedHash("session", token), await savedHash());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    // Other apps share this domain, so keep it to Stroll's own pages.
    path: BASE_PATH || "/",
    maxAge: YEAR,
  });
  await visitEntered(id);
}

export async function endSession() {
  const hash = await savedHash();
  if (hash) await callAs(null, "end_session", hash);
  (await cookies()).delete({ name: COOKIE, path: BASE_PATH || "/" });
}
