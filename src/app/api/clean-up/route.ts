import { callAs } from "@/lib/db";
import { missingEnv } from "@/lib/env";

/**
 * Deletes old chat. Vercel calls this daily (see vercel.json), and visits to
 * the front page trigger the same thing. Harmless if anyone else calls it.
 */
export async function GET() {
  if (missingEnv().length) return new Response(null, { status: 503 });
  await callAs(null, "clean_up_if_due");
  return new Response(null, { status: 204 });
}
