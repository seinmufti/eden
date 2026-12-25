import "server-only";
import { keyedHash } from "./session";

/**
 * Off unless ADDRESS_BANS=on. Vercel sets this header, and it is the visitor's
 * own address even though Stroll is reached through the Nordlys site. If hosting
 * changes, check that again: banning a shared address would lock out everyone.
 */
export function hashAddress(request: Request) {
  if (process.env.ADDRESS_BANS !== "on") return null;
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return address ? keyedHash("address", address) : null;
}
