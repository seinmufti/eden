export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 24;

/** Returns the cleaned nickname, or null if it can't be used. */
export function cleanNickname(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input
    .normalize("NFKC")
    // Control and invisible characters let people fake blank or copied names.
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const length = [...name].length;
  if (length < NICKNAME_MIN || length > NICKNAME_MAX) return null;
  return /[\p{L}\p{N}]/u.test(name) ? name : null;
}
