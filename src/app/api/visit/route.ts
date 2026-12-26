import { missingEnv } from "@/lib/env";
import { countVisit } from "@/lib/visit";

/** Counts someone reaching the front page. */
export async function POST(request: Request) {
  if (missingEnv().length) return new Response(null, { status: 503 });
  const body = await request.json().catch(() => null);
  // Vercel sets this header from the visitor's address.
  await countVisit(body?.fromMeta === true, request.headers.get("x-vercel-ip-country"));
  return new Response(null, { status: 204 });
}
