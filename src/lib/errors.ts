const MESSAGES: Record<string, string> = {
  not_active: "Your session ended. Reload the page to come back in.",
  not_member: "You're no longer in this room. Reload to rejoin.",
  not_found: "That's not available any more.",
  ended: "This conversation has ended.",
  slow_down: "You're going too fast. Wait a few seconds and try again.",
  bad_message: "Messages need between 1 and 2,000 characters.",
  bad_reason: "Add a reason, and keep it short.",
  already_resolved: "Someone already handled this report.",
};

/** Turns a code raised by a database function into something to show. */
export function explain(error: { message?: string } | null | undefined) {
  return MESSAGES[error?.message ?? ""] ?? "Something went wrong. Try again in a moment.";
}
