"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { micProblem, tryMic } from "@/lib/mic";
import { Face } from "./Faces";
import { RoomView, type Accounts } from "./RoomView";

const button = "flex h-10 items-center rounded-lg px-5 text-sm";

/** With voice, nobody joins until their microphone works. They can mute once they're in. */
export function TopicRoom({
  id,
  name,
  me,
  nickname,
  voice,
  accounts,
}: {
  id: string;
  name: string;
  me: string;
  nickname: string;
  voice: boolean;
  accounts: Accounts;
}) {
  const [mic, setMic] = useState<"asking" | "works" | { problem: string }>(voice ? "asking" : "works");

  const asking = mic === "asking";
  useEffect(() => {
    if (!asking) return;
    let stopped = false;
    tryMic().then(
      () => !stopped && setMic("works"),
      (cause) => !stopped && setMic({ problem: micProblem(cause) }),
    );
    return () => {
      stopped = true;
    };
  }, [asking]);

  // Coming back to this page checks again.
  useEffect(() => () => setMic(voice ? "asking" : "works"), [voice]);

  if (mic === "works") {
    return (
      <RoomView
        roomId={id}
        kind="public"
        me={me}
        voice={voice}
        accounts={accounts}
        title={name}
        start={
          <Link href="/" className="flex h-10 items-center rounded-lg border border-line px-4 text-sm font-semibold hover:bg-curb">
            All rooms
          </Link>
        }
      />
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-[min(1.75rem,4svh)] px-4 py-[min(4rem,6svh)] text-center">
      <Face name={nickname} className="size-[min(6rem,22svh)]" />
      <h1 className="text-3xl font-bold text-balance sm:text-4xl">{asking ? "Allow your microphone…" : `Turn on your mic to join ${name}`}</h1>
      {!asking && (
        <p role="alert" className="text-lg text-balance">
          {mic.problem}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-3">
        {!asking && (
          <button className={`${button} bg-night font-bold text-white hover:bg-night-soft`} onClick={() => setMic("asking")}>
            Try again
          </button>
        )}
        <Link href="/" className={`${button} border border-line font-semibold hover:bg-curb`}>
          All rooms
        </Link>
      </div>
    </main>
  );
}
