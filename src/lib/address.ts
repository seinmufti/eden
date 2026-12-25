import "server-only";
import { isIPv6 } from "node:net";
import { keyedHash } from "./session";

/** Homes get a whole block of IPv6 addresses (a /64), so that block counts as one. */
export function networkOf(address: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  if (!isIPv6(address)) return address;
  const [start, end] = address.toLowerCase().split("%")[0].split("::");
  const head = start ? start.split(":") : [];
  const tail = end ? end.split(":") : [];
  const parts = end === undefined ? head : [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail];
  return parts.slice(0, 4).map((part) => parseInt(part, 16).toString(16)).join(":");
}

/**
 * Used for bans and for limits per network. Off unless ADDRESS_BANS=on. Vercel sets this header, and it is the visitor's
 * own address even though Stroll is reached through the Nordlys site. If hosting
 * changes, check that again: banning a shared address would lock out everyone.
 */
export function hashAddress(request: Request) {
  if (process.env.ADDRESS_BANS !== "on") return null;
  const address = request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  return address ? keyedHash("address", networkOf(address)) : null;
}
