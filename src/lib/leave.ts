import { BASE_PATH } from "./base-path";

/**
 * Runs when the tab closes or navigates away, when normal requests get
 * cancelled. Returns the clean-up function.
 */
export function leaveOnClose(what: { room: string } | { waiting: true }) {
  const onHide = () => navigator.sendBeacon(`${BASE_PATH}/api/leave`, JSON.stringify(what));
  // A page brought back by the Back button has already left, so start fresh.
  const onShow = (event: PageTransitionEvent) => event.persisted && location.reload();
  addEventListener("pagehide", onHide);
  addEventListener("pageshow", onShow);
  return () => {
    removeEventListener("pagehide", onHide);
    removeEventListener("pageshow", onShow);
  };
}
