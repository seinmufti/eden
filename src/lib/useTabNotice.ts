"use client";

import { useEffect, useRef } from "react";
import type { Message } from "./types";

const TITLE = "Stroll";
const DOT = '<circle cx="25" cy="-25" r="17" fill="#ff3355" stroke="#201c2b" stroke-width="5"/>';

let dotted: Promise<string> | undefined;
let wanted = false;

/** Puts a red dot on the tab's icon, or takes it off. */
async function showDot(on: boolean) {
  wanted = on;
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
  if (!link) return;
  const plain = (link.dataset.plain ??= link.href);
  if (!on) {
    if (link.href !== plain) link.href = plain;
    return;
  }
  dotted ??= fetch(plain)
    .then((response) => response.text())
    .then((svg) => `data:image/svg+xml,${encodeURIComponent(svg.replace("</svg>", `${DOT}</svg>`))}`);
  try {
    const href = await dotted;
    if (wanted && link.href !== href) link.href = href; // They may have come back meanwhile.
  } catch {
    dotted = undefined; // The title still says it.
  }
}

function show(notice: string | null) {
  const title = notice ? `${notice} · ${TITLE}` : TITLE;
  if (document.title !== title) document.title = title;
  void showDot(notice !== null);
}

/** While Stroll is in a background tab, the tab says how many messages came in, or that a match was found. */
export function useTabNotice(messages: Message[], me: string, isMatch: boolean, loaded: boolean) {
  // The newest message they have had on screen. In a match, all of them are new.
  const seen = useRef<number | null>(isMatch ? 0 : null);
  const seenMatch = useRef(!isMatch);

  useEffect(() => {
    const update = () => {
      const newest = messages.at(-1)?.id ?? seen.current ?? (loaded ? 0 : null); // In an empty room, the first one is news.
      if (!document.hidden) {
        seen.current = newest;
        seenMatch.current = true;
        return show(null);
      }
      seen.current ??= newest; // What was said before they came isn't news.
      const since = seen.current ?? 0;
      const news = messages.filter(({ id, user_id }) => id > since && user_id !== me);
      const count = news.length;
      const mentionsMe = ({ mentions }: Message) => mentions?.some(({ id }) => id === me);
      const forMe = news.findLast((message) => mentionsMe(message) || message.reply?.user_id === me);
      if (forMe) show(`${forMe.author_name} ${mentionsMe(forMe) ? "mentioned" : "replied to"} you`);
      else if (count) show(count === 1 ? "(1) New message" : `(${count}) New messages`);
      else show(seenMatch.current ? null : "Someone's here!");
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, [messages, me, loaded]);

  useEffect(() => () => show(null), []);
}
