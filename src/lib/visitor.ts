import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "./supabase/server";
import type { Status } from "./types";
import { missingEnv } from "./env";

/** Who is visiting. `status` is null until they have entered. */
export async function getVisitor() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims.sub ?? null;
  if (!id) return { supabase, id, status: null };
  const { data: status, error } = await supabase.rpc("my_status");
  if (error) throw new Error(`my_status failed: ${error.message}`);
  return { supabase, id, status: status as Status | null };
}

/** For pages past the entrance: sends everyone else to the front page. */
export async function requireVisitor() {
  await connection(); // Never decide this at build time.
  if (missingEnv().length) redirect("/");
  const { supabase, id, status } = await getVisitor();
  if (!id || !status || status.ban) redirect("/");
  return { supabase, id, status };
}
