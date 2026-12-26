import "server-only";
import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { BASE_PATH } from "./base-path";
import { callAs } from "./db";

const COOKIE = "stroll_visit";
const DAY = 60 * 60 * 24;

async function savedVisit() {
  const id = (await cookies()).get(COOKIE)?.value;
  return id && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : null;
}

/** The cookie keeps one person from counting twice in a day. */
export async function countVisit(fromMeta: boolean, country: string | null) {
  const id = (await savedVisit()) ?? randomUUID();
  await callAs(null, "count_visit", id, fromMeta, country && /^[A-Z]{2}$/.test(country) ? country : null);
  (await cookies()).set(COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: BASE_PATH || "/",
    maxAge: DAY,
  });
}

/** Counting must never keep anyone out, so a failure is only logged. */
export async function visitEntered(user: string) {
  const id = await savedVisit();
  if (id) await callAs(null, "visit_entered", id, user).catch((error) => console.error("Visit not counted:", error));
}
