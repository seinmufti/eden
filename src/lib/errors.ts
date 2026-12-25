const MESSAGES: Record<string, string> = {
  not_active: "Your session ended. Reload the page to come back in.",
  not_member: "You're no longer in this room. Reload to rejoin.",
  not_found: "That's not available any more.",
  full: "This room is full. Try again when someone leaves.",
  ended: "This conversation has ended.",
  slow_down: "You're going too fast. Wait a few seconds and try again.",
  bad_message: "Messages need between 1 and 2,000 characters.",
  bad_reason: "Add a reason, and keep it short.",
  need_account: "Register with your email first, then you can add friends.",
  they_are_guest: "They're here as a guest. Only registered people can be friends.",
  you_blocked_them: "You've blocked them. Unblock them first.",
  offline: "Can't reach Stroll. Check your connection and try again.",
  already_resolved: "Someone already handled this report.",
};

/** Turns a code raised by a database function into something to show. */
export function explain(code: string) {
  return MESSAGES[code] ?? "Something went wrong. Try again in a moment.";
}
