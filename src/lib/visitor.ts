import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { callAs } from "./db";
import { missingEnv } from "./env";
import { readSession } from "./session";
import type { Status } from "./types";

/** Who is visiting, or null if they haven't entered. */
export async function getVisitor() {
  const id = await readSession();
  const status = id && (await callAs<Status | null>(id, "my_status"));
  return id && status ? { id, status } : null;
}

/** For pages past the entrance: sends everyone else to the front page. */
export async function requireVisitor() {
  await connection(); // Never decide this at build time.
  if (missingEnv().length) redirect("/");
  const visitor = await getVisitor();
  if (!visitor || visitor.status.ban) redirect("/");
  return visitor;
}
