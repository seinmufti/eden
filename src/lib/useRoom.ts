"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { BASE_PATH } from "./base-path";
import { explain } from "./errors";
import { leaveOnClose } from "./leave";
import { createClient } from "./supabase/client";
import type { Message, Person } from "./types";

const PING_MS = 20_000;
const KEEP_MESSAGES = 300;

// Joining and leaving run strictly in order. Otherwise leaving a room and
// coming straight back could land the "leave" after the "join".
let lastStep: Promise<unknown> = Promise.resolve();
const inOrder = <T,>(step: () => Promise<T>) => {
  const next = lastStep.then(step, step);
  lastStep = next.catch(() => {});
  return next;
};

function merge(current: Message[], incoming: Message[]) {
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id).slice(-KEEP_MESSAGES);
}

export function useRoom(roomId: string, kind: "public" | "match") {
  const [messages, setMessages] = useState<Message[]>([]);
  const [members, setMembers] = useState<Person[]>([]);
  const [connected, setConnected] = useState(false);
  const [ended, setEnded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClient();
    let stopped = false;
    let channel: RealtimeChannel | null = null;

    async function ping() {
      const { data, error } = await supabase.rpc("room_ping", { p_room: roomId });
      if (stopped) return;
      if (error?.message === "not_active") return location.assign(BASE_PATH || "/");
      if (error?.message === "not_member" && kind === "public") {
        await supabase.rpc("join_room", { p_room: roomId });
        return;
      }
      if (error) return; // Offline or a hiccup. The next ping will tell.
      setMembers(data.members);
      setEnded(data.ended);
    }

    async function loadHistory() {
      const { data, error } = await supabase.rpc("room_history", { p_room: roomId });
      if (stopped) return;
      if (error) setProblem(explain(error));
      else setMessages((current) => merge(current, data));
    }

    inOrder(async () => {
      if (stopped) return;
      const { error } = await supabase.rpc("join_room", { p_room: roomId });
      if (stopped) return;
      if (error) return setProblem(explain(error));
      await supabase.realtime.setAuth();
      if (stopped) return;
      channel = supabase
        .channel(`room:${roomId}`, { config: { private: true } })
        .on("broadcast", { event: "message" }, ({ payload }) =>
          setMessages((current) => merge(current, [payload as Message])),
        )
        .on("broadcast", { event: "join" }, ({ payload }) =>
          setMembers((current) => [
            ...current.filter((person) => person.id !== payload.id),
            payload as Person,
          ]),
        )
        .on("broadcast", { event: "leave" }, ({ payload }) =>
          setMembers((current) => current.filter((person) => person.id !== payload.id)),
        )
        .on("broadcast", { event: "ended" }, () => setEnded(true))
        .subscribe((state) => {
          if (stopped) return;
          setConnected(state === "SUBSCRIBED");
          // Also runs after a dropped connection, to fetch what was missed.
          if (state === "SUBSCRIBED") {
            void loadHistory();
            void ping();
          }
        });
    }).catch(() => !stopped && setProblem("Can't reach Eden. Check your connection and reload."));

    const timer = setInterval(ping, PING_MS);
    const stopListening = leaveOnClose({ room: roomId });
    return () => {
      stopped = true;
      clearInterval(timer);
      stopListening();
      void inOrder(async () => {
        if (channel) await supabase.removeChannel(channel);
        // Matches are ended on purpose, by the Next and Stop buttons.
        if (kind === "public") await supabase.rpc("leave_room", { p_room: roomId });
      });
    };
  }, [roomId, kind]);

  /** Returns what went wrong, or null once sent. */
  const send = useCallback(
    async (body: string) => {
      const supabase = createClient();
      const attempt = () => supabase.rpc("send_message", { p_room: roomId, p_body: body });
      let { data, error } = await attempt();
      if (error?.message === "not_member" && kind === "public") {
        await supabase.rpc("join_room", { p_room: roomId });
        ({ data, error } = await attempt());
      }
      if (error) return explain(error);
      setMessages((current) => merge(current, [data as Message]));
      return null;
    },
    [roomId, kind],
  );

  return { messages, members, connected, ended, problem, send };
}
