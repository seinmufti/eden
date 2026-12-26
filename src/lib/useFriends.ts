"use client";

import { useCallback, useEffect, useState } from "react";
import { call } from "./call";
import { explain } from "./errors";
import type { Friends } from "./types";

/** Friends and requests, kept up to date, and at once when `news` changes. `friends` is null until they have loaded. */
export function useFriends(enabled = true, { news = "", refreshMs = 10_000 } = {}) {
  const [friends, setFriends] = useState<Friends | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await call<Friends>("my_friends");
    if (!error) setFriends(data);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const check = () => !document.hidden && void refresh();
    const first = setTimeout(check);
    const timer = setInterval(check, refreshMs);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, refresh, news, refreshMs]);

  /** Returns what went wrong, or null. */
  const act = useCallback(
    async (fn: "add_friend" | "accept_friend" | "remove_friend", args: Record<string, string>) => {
      const { error } = await call(fn, args);
      const message = error ? explain(error) : null;
      setProblem(message);
      await refresh();
      return message;
    },
    [refresh],
  );

  return { friends, problem, act };
}
