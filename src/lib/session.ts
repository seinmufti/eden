import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { BASE_PATH } from "./base-path";

const COOKIE = "stroll_session";
const YEAR = 60 * 60 * 24 * 365;

export const keyedHash = (purpose: string, value: string) =>
  createHmac("sha256", process.env.SESSION_SECRET!).update(`${purpose}:${value}`).digest("base64url");

/** The signed-in person's id, or null. */
export async function readSession() {
  const [id, signature] = ((await cookies()).get(COOKIE)?.value ?? "").split(".");
  if (!id || !signature) return null;
  const expected = Buffer.from(keyedHash("session", id));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected) ? id : null;
}

export async function startSession(id: string) {
  (await cookies()).set(COOKIE, `${id}.${keyedHash("session", id)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    // Other apps share this domain, so keep it to Stroll's own pages.
    path: BASE_PATH || "/",
    maxAge: YEAR,
  });
}

export async function endSession() {
  (await cookies()).delete({ name: COOKIE, path: BASE_PATH || "/" });
}
