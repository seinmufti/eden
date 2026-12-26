const MESSAGES: Record<string, string> = {
  not_active: "Your session ended. Reload the page to come back in.",
  not_member: "You're no longer in this room. Reload to rejoin.",
  not_friends: "You're not friends any more.",
  not_found: "That's not available any more.",
  full: "This room is full. Try again when someone leaves.",
  kicked: "You were voted out of this room. Try again in 10 minutes.",
  few_people: "Kicking someone needs at least 3 people in the room.",
  vote_wait: "There was a vote just now. Try again in 2 minutes.",
  ended: "This conversation has ended.",
  slow_down: "You're going too fast. Wait a few seconds and try again.",
  bad_message: "Messages need between 1 and 2,000 characters.",
  bad_reason: "Add a reason, and keep it short.",
  many_requests: "You've sent a lot of friend requests today. Try again tomorrow.",
  you_blocked_them: "You've blocked them. Unblock them first.",
  offline: "Can't reach Stroll. Check your connection and try again.",
  already_resolved: "Someone already handled this report.",
};

/** Turns a code raised by a database function into something to show. */
export function explain(code: string) {
  return MESSAGES[code] ?? "Something went wrong. Try again in a moment.";
}
