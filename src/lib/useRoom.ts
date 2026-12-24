"use client";

import { useCallback, useEffect, useState } from "react";
import { BASE_PATH } from "./base-path";
import { call, callOnClose } from "./call";
import { explain } from "./errors";
import type { Message, Person } from "./types";

const SYNC_MS = 2_000;
const HIDDEN_SYNC_MS = 10_000;
const KEEP_MESSAGES = 300;

type Sync = { ended: boolean; members: Person[]; messages: Message[] };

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

export function useRoom(room: string, kind: "public" | "match") {
  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<Person[]>([]);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The newest message a sync has returned. Messages we send ourselves don't
    // move it, because something from someone else may sit just before them.
    let after: number | null = null;
    let syncing = false;

    async function sync() {
      if (stopped || syncing) return;
      clearTimeout(timer);
      syncing = true;
      const { data, error } = await call<Sync>("room_sync", { room, after });
      syncing = false;
      if (stopped) return;
      if (error === "not_active") return location.assign(BASE_PATH || "/");
      if (error === "not_member" && kind === "public") await call("join_room", { room });
      setConnected(!error || error === "not_member");
      if (data) {
        after = data.messages.at(-1)?.id ?? after;
        setMessages((current) => merge(current, data.messages));
        setMembers(data.members);
        setEnded(data.ended);
        if (data.ended) return; // Nothing more can happen in here.
      }
      timer = setTimeout(sync, document.hidden ? HIDDEN_SYNC_MS : SYNC_MS);
    }

    void inOrder(async () => {
      if (stopped) return;
      const { error } = await call("join_room", { room });
      if (stopped) return;
      if (error === "not_active") location.assign(BASE_PATH || "/");
      else if (error) setProblem(explain(error));
      else void sync();
    });

    const onVisible = () => !document.hidden && after !== null && void sync();
    document.addEventListener("visibilitychange", onVisible);
    const stopListening = callOnClose("leave_room", { room });
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      stopListening();
      // Matches are ended on purpose, by the Next and Stop buttons.
      if (kind === "public") void inOrder(() => call("leave_room", { room }));
    };
  }, [room, kind]);

  /** Returns what went wrong, or null once sent. */
  const send = useCallback(
    async (body: string) => {
      const attempt = () => call<Message>("send_message", { room, body });
      let result = await attempt();
      if (result.error === "not_member" && kind === "public") {
        await call("join_room", { room });
        result = await attempt();
      }
      const { data, error } = result;
      if (error !== null) return explain(error);
      setMessages((current) => merge(current, [data]));
      return null;
    },
    [room, kind],
  );

  return { messages, members, connected, ended, problem, send };
}
