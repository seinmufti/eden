"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "./base-path";
import { call, callOnClose } from "./call";
import { explain } from "./errors";
import { every } from "./ticker";
import type { Like, Member, Message, Person, Quote, Unsent, Vote } from "./types";

const SYNC_MS = 2_000;
const LIVELY_SYNC_MS = 700; // While people are talking.
const LIVELY_MS = 30_000;
const HIDDEN_SYNC_MS = 10_000;
const KEEP_MESSAGES = 300;
// One request that never comes back would otherwise hold up everything after it.
const SYNC_GIVE_UP_MS = 8_000;
const SEND_GIVE_UP_MS = 20_000;
const TYPING_GIVE_UP_MS = 3_000;
const TYPING_REPEAT_MS = 3_000; // The database forgets after six seconds.

type Sync = { ended: boolean; vote: Vote | null; members: Member[]; messages: Message[]; likes: Like[] };

// Joining and leaving run strictly in order. Otherwise leaving a room and
// coming straight back could land the "leave" after the "join".
let lastStep: Promise<unknown> = Promise.resolve();
const inOrder = <T,>(step: () => Promise<T>) => {
  const next = lastStep.then(step, step);
  lastStep = next.catch(() => {});
  return next;
};

function merge(current: Message[], incoming: Message[]) {
  if (incoming.length === 0) return current;
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-KEEP_MESSAGES);
}

export function useRoom(room: string, kind: "public" | "match", me: string) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [unsent, setUnsent] = useState<Unsent[]>([]);
  const [likes, setLikes] = useState<ReadonlyMap<number, Like>>(new Map());
  const [members, setMembers] = useState<Member[]>([]);
  const [vote, setVote] = useState<Vote | null>(null);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // When we last said we were typing (0 for not typing), and that request.
  const typingSince = useRef(0);
  const typingCall = useRef<Promise<unknown>>(Promise.resolve());

  // When anyone last wrote or typed.
  const livelyAt = useRef(0);

  // Our own saved messages. A sync can bring one before the answer to sending it does.
  const saved = useRef(new Set<number>());
  const lastUnsent = useRef(0);
  const sendCall = useRef<Promise<unknown>>(Promise.resolve());

  // Goes up when a like of ours starts and ends, so a sync from before it can't undo it on screen.
  const likeChanges = useRef(0);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The newest message a sync has returned. Messages we send ourselves don't
    // move it, because something from someone else may sit just before them.
    let after: number | null = null;
    let syncing = false;
    let open = false; // Joined, and not ended.

    async function sync() {
      if (stopped || syncing) return;
      clearTimeout(timer);
      syncing = true;
      const changes = likeChanges.current;
      const { data, error } = await call<Sync>("room_sync", { room, after }, SYNC_GIVE_UP_MS);
      syncing = false;
      if (stopped) return;
      if (error === "not_active") return location.assign(BASE_PATH || "/");
      if (error === "not_member" && kind === "public") {
        const rejoined = await call("join_room", { room });
        if (stopped) return;
        if (rejoined.error === "full" || rejoined.error === "kicked") {
          stopped = true; // Or it would join again by itself later.
          return setProblem(explain(rejoined.error));
        }
      }
      setConnected(!error || error === "not_member");
      if (data) {
        after = data.messages.at(-1)?.id ?? after;
        if (data.vote || data.messages.length > 0 || data.members.some(({ id, typing }) => typing && id !== me)) livelyAt.current = Date.now();
        for (const { id, user_id, body } of data.messages) {
          if (user_id !== me || saved.current.has(id)) continue;
          saved.current.add(id);
          setUnsent((current) => {
            const same = current.findIndex((message) => message.body === body);
            return same < 0 ? current : current.filter((_, index) => index !== same);
          });
        }
        setMessages((current) => merge(current, data.messages));
        if (changes === likeChanges.current) setLikes(new Map(data.likes.map((like) => [like.id, like])));
        setMembers(data.members);
        setVote(data.vote);
        setEnded(data.ended);
        open = !data.ended;
        if (data.ended) {
          // A ban ends a chat too. One that came while this was being answered only shows up now.
          const { error: banned } = await call("room_sync", { room, after });
          if (!stopped && banned === "not_active") location.assign(BASE_PATH || "/");
          return; // Nothing more can happen in here.
        }
      }
      const lively = Date.now() - livelyAt.current < LIVELY_MS;
      timer = setTimeout(sync, document.hidden ? HIDDEN_SYNC_MS : lively ? LIVELY_SYNC_MS : SYNC_MS);
    }

    void inOrder(async () => {
      if (stopped) return;
      const { error } = await call("join_room", { room });
      if (stopped) return;
      if (error === "not_active") location.assign(BASE_PATH || "/");
      else if (error) setProblem(explain(error));
      else {
        open = true;
        void sync();
      }
    });

    // Browsers slow a background tab's timers to one a minute, which is late for a new message.
    const stopTicking = every(HIDDEN_SYNC_MS, () => document.hidden && open && void sync());

    const onVisible = () => !document.hidden && after !== null && void sync();
    document.addEventListener("visibilitychange", onVisible);
    const stopListening = callOnClose("close_room", { room });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stopTicking();
      document.removeEventListener("visibilitychange", onVisible);
      stopListening();
      // Matches are ended on purpose, by the Next and Stop buttons.
      if (kind === "public") void inOrder(() => call("leave_room", { room }));
    };
  }, [room, kind, me]);

  const setTyping = useCallback(
    (typing: boolean) => {
      if (typing ? Date.now() - typingSince.current < TYPING_REPEAT_MS : !typingSince.current) return;
      typingSince.current = typing ? Date.now() : 0;
      if (typing) livelyAt.current = Date.now();
      typingCall.current = typingCall.current.then(() => call("set_typing", { room, typing }, TYPING_GIVE_UP_MS));
    },
    [room],
  );

  /** Returns what went wrong, or null once sent. */
  const deliver = useCallback(
    async ({ id, body, mentions, reply }: Unsent) => {
      const args = { room, body, mentions: mentions?.map((person) => person.id), reply: reply?.id };
      const attempt = () => call<Message>("send_message", args, SEND_GIVE_UP_MS);
      // Sending clears "typing", so it has to arrive after it.
      typingSince.current = 0;
      await typingCall.current;
      let result = await attempt();
      if (result.error === "not_member" && kind === "public") {
        const rejoined = await call("join_room", { room });
        if (rejoined.error) return explain(rejoined.error);
        result = await attempt();
      }
      const { data, error } = result;
      if (error !== null) return explain(error);
      saved.current.add(data.id);
      livelyAt.current = Date.now();
      setMessages((current) => merge(current, [data]));
      setUnsent((current) => current.filter((message) => message.id !== id));
      return null;
    },
    [room, kind],
  );

  /** One at a time, so they arrive in the order they were written. */
  const queue = useCallback(
    (message: Unsent) => {
      sendCall.current = sendCall.current.then(async () => {
        const problem = await deliver(message);
        if (problem) setUnsent((current) => current.map((other) => (other.id === message.id ? { ...other, problem } : other)));
      });
    },
    [deliver],
  );

  /** Shows at once, and says so on the message if it fails. */
  const send = useCallback(
    (body: string, mentions: Person[], reply: Quote | null) => {
      const message = { id: --lastUnsent.current, user_id: me, author_name: "", body, created_at: new Date().toISOString(), mentions, reply, problem: null };
      setUnsent((current) => [...current, message]);
      queue(message);
    },
    [me, queue],
  );

  const resend = useCallback(
    (message: Unsent) => {
      setUnsent((current) => current.map((other) => (other.id === message.id ? { ...other, problem: null } : other)));
      queue(message);
    },
    [queue],
  );

  const discard = useCallback((message: Unsent) => setUnsent((current) => current.filter(({ id }) => id !== message.id)), []);

  /** Shows at once. If it fails, the next sync puts it back. */
  const like = useCallback(
    async (message: number, liked: boolean) => {
      likeChanges.current++;
      setLikes((current) => {
        const { count, mine } = current.get(message) ?? { count: 0, mine: false };
        if (mine === liked) return current;
        return new Map(current).set(message, { id: message, count: count + (liked ? 1 : -1), mine: liked });
      });
      await call("like_message", { room, message, liked });
      likeChanges.current++;
    },
    [room],
  );

  return { messages, unsent, likes, like, members, vote, connected, ended, problem, send, resend, discard, setTyping };
}
