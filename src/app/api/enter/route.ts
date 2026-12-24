import { createHmac } from "node:crypto";
import { missingEnv } from "@/lib/env";
import { cleanNickname } from "@/lib/nickname";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const fail = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Off unless ADDRESS_BANS=on. Eden is reached through the Nordlys site, and if
 * that makes everyone look like one address, banning it would lock out everyone.
 * Turn it on only after checking that two visitors get different addresses.
 */
function hashAddress(request: Request) {
  if (process.env.ADDRESS_BANS !== "on") return null;
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (!address) return null;
  return createHmac("sha256", process.env.IP_HASH_SECRET!).update(address).digest("hex");
}

export async function POST(request: Request) {
  if (missingEnv().length) return fail("Eden isn't set up yet.", 503);

  const body = await request.json().catch(() => null);
  if (body?.ageConfirmed !== true) return fail("You need to be 18 or older to use Eden.", 400);
  const nickname = cleanNickname(body.nickname);
  if (!nickname) return fail("Pick a nickname between 2 and 24 characters, with at least one letter or number.", 400);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return fail("Your session ended. Reload the page and try again.", 401);

  const { data: result, error } = await createAdminClient().rpc("enter_eden", {
    p_user: data.user.id,
    p_nickname: nickname,
    p_ip_hash: hashAddress(request),
  });
  if (error) {
    console.error("enter_eden failed:", error.message);
    return fail("Something went wrong on our side. Try again in a moment.", 500);
  }
  if (result === "banned") return fail("You're banned from Eden right now.", 403);
  return Response.json({ nickname });
}
