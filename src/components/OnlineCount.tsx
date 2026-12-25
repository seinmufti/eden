"use client";

import { useEffect, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";

const REFRESH_MS = 10_000;

/** "12 people online now", kept up to date. */
export function OnlineCount({ initial }: { initial: number }) {
  const [online, setOnline] = useState(initial);
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const answer = await fetch(`${BASE_PATH}/api/online`)
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
      if (!stopped && typeof answer?.online === "number") setOnline(answer.online);
    };
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return (
    <p className="flex items-center gap-2 text-sm font-medium tabular-nums">
      <span aria-hidden="true" className={`size-2 rounded-full ${online ? "animate-pulse bg-[#3ddc97]" : "bg-line"}`} />
      {online === 0 ? "Nobody online right now" : `${online} ${online === 1 ? "person" : "people"} online now`}
    </p>
  );
}
