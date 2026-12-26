/** The answer of any action carries this while Stroll is being updated: how many seconds are left. */
export const UPDATE_HEADER = "x-stroll-update";

export type Update = { began: number; ends: number };

let current: Update | null = null;
const listeners = new Set<() => void>();

export const updateNow = () => current;

export function onUpdate(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Servers can be a few seconds behind each other, so an update only ever gets longer. */
export function noteUpdate(seconds: string | null) {
  const left = Number(seconds);
  if (!left) return;
  const now = Date.now();
  const ends = now + left * 1000;
  if (current && ends < current.ends + 3_000) return;
  current = { began: current?.began ?? now, ends };
  for (const listener of listeners) listener();
}
