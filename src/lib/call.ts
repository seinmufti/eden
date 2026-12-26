import { BASE_PATH } from "./base-path";
import { noteUpdate, UPDATE_HEADER } from "./updating";

type Result<T> = { data: T; error: null } | { data: null; error: string };

/** Runs one of the actions listed in src/app/api/call/route.ts. Give it `giveUpMs` to count no answer by then as offline. */
export async function call<T = null>(fn: string, args: Record<string, unknown> = {}, giveUpMs?: number): Promise<Result<T>> {
  try {
    const response = await fetch(`${BASE_PATH}/api/call`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fn, args }),
      signal: giveUpMs ? AbortSignal.timeout(giveUpMs) : undefined,
    });
    noteUpdate(response.headers.get(UPDATE_HEADER));
    return (await response.json()) as Result<T>;
  } catch {
    return { data: null, error: "offline" };
  }
}

/**
 * Runs an action when the tab closes or navigates away, when normal requests
 * get cancelled. Returns the clean-up function.
 */
export function callOnClose(fn: string, args: Record<string, unknown> = {}) {
  const onHide = () => navigator.sendBeacon(`${BASE_PATH}/api/call`, JSON.stringify({ fn, args }));
  // A page brought back by the Back button has already left, so start fresh.
  const onShow = (event: PageTransitionEvent) => event.persisted && location.reload();
  addEventListener("pagehide", onHide);
  addEventListener("pageshow", onShow);
  return () => {
    removeEventListener("pagehide", onHide);
    removeEventListener("pageshow", onShow);
  };
}
