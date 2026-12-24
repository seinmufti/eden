"use client";

import { useEffect, useEffectEvent } from "react";
import { BASE_PATH } from "./base-path";
import { createClient } from "./supabase/client";

/** Things sent to one person: a match was found, or they were banned. */
export function useMyChannel(me: string, onMatched?: () => void) {
  const matched = useEffectEvent(() => onMatched?.());

  useEffect(() => {
    const supabase = createClient();
    let stopped = false;
    let remove = () => {};
    supabase.realtime.setAuth().then(() => {
      if (stopped) return;
      const channel = supabase
        .channel(`user:${me}`, { config: { private: true } })
        .on("broadcast", { event: "matched" }, () => matched())
        .on("broadcast", { event: "banned" }, () => location.assign(BASE_PATH || "/"))
        .subscribe();
      remove = () => void supabase.removeChannel(channel);
    });
    return () => {
      stopped = true;
      remove();
    };
  }, [me]);
}
