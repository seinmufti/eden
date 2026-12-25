import { connection } from "next/server";
import { callAs } from "@/lib/db";
import { missingEnv } from "@/lib/env";

/** How many people are online, for the front page. Anyone may ask. */
export async function GET() {
  await connection();
  if (missingEnv().length) return Response.json({ online: null }, { status: 503 });
  const online = Number(await callAs(null, "online_count"));
  // Shared for a few seconds, so many visitors don't mean many database calls.
  return Response.json({ online }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=5" } });
}
