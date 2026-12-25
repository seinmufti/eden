export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const USERNAME_RULE = "Use 3 to 20 letters, numbers or underscores.";

/** Turns whatever is typed into something a username can hold. */
export const toUsername = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, USERNAME_MAX);

/** Returns the username, or null if it can't be used. */
export function cleanUsername(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(name) ? name : null;
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;
export const PASSWORD_RULE = `Use at least ${PASSWORD_MIN} characters.`;
