import type { Person } from "./types";

const inWord = /[\p{L}\p{N}_]/u;

/** Cuts a text at every "@name" of these people. With names that begin the same, the longest one counts. */
export function splitMentions(text: string, people: Person[]) {
  const parts: { text: string; person?: Person }[] = [];
  const longestFirst = people.toSorted((a, b) => b.nickname.length - a.nickname.length);
  let plainFrom = 0;
  for (let at = text.indexOf("@"); at >= 0; at = text.indexOf("@", at + 1)) {
    if (at > 0 && inWord.test(text[at - 1])) continue; // An email address.
    const person = longestFirst.find(({ nickname }) => text.startsWith(nickname, at + 1) && !inWord.test(text[at + 1 + nickname.length] ?? ""));
    if (!person) continue;
    if (at > plainFrom) parts.push({ text: text.slice(plainFrom, at) });
    plainFrom = at + 1 + person.nickname.length;
    parts.push({ text: text.slice(at, plainFrom), person });
    at = plainFrom - 1;
  }
  if (plainFrom < text.length) parts.push({ text: text.slice(plainFrom) });
  return parts;
}

/** Who a text mentions. Of people with the same name, only one who was `picked` from the list counts. */
export function mentionedIn(text: string, people: Person[], picked: ReadonlySet<string>) {
  const clear = people.filter(({ id, nickname }) => picked.has(id) || people.filter((other) => other.nickname === nickname).length === 1);
  return [...new Set(splitMentions(text, clear).flatMap(({ person }) => person ?? []))];
}

/** The "@na" being typed just before the cursor: where it starts, and the name so far. */
export function mentionAt(text: string, cursor: number) {
  const match = /(?:^|[^\p{L}\p{N}_@])@([^@\n]{0,24})$/u.exec(text.slice(0, cursor));
  return match && { start: cursor - match[1].length - 1, name: match[1] };
}
