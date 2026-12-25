"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { call, callOnClose } from "@/lib/call";
import { explain } from "@/lib/errors";
import { captureOptions, micSettings } from "@/lib/mic";
import { every } from "@/lib/ticker";
import type { MatchMode } from "@/lib/types";
import { Face } from "./Faces";
import { QuietDude } from "./QuietDude";
import { RoomView, type Accounts } from "./RoomView";

const POLL_MS = 3000;
const QUIET_MS = 15_000;
const BOT_MS = 8_000;
const BOT_AGAIN_MS = 10 * 60_000; // As long as for a person you just left.

let leftBot = -Infinity;

const strong = "h-10 rounded-lg bg-night px-5 text-sm font-bold text-white hover:bg-night-soft disabled:opacity-60";
const quiet = "h-10 rounded-lg border border-line px-5 text-sm font-semibold hover:bg-curb disabled:opacity-60";

type Stage = { at: "asking" } | { at: "refused" } | { at: "waiting" } | { at: "bot" } | { at: "matched"; room: string };

const STRANGERS = ["wren", "poppy", "atlas", "juno", "sage", "echo", "fable", "onyx", "clover", "rio"];

/** You, and someone who keeps changing until a real person turns up. */
function Searching({ nickname, still }: { nickname: string; still: boolean }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setTurn((current) => current + 1), 1400);
    return () => clearInterval(timer);
  }, [still]);
  return (
    <div className="flex items-center self-center">
      <Face name={nickname} className="size-[min(6rem,22svh)]" />
      <Face key={turn} name={STRANGERS[turn % STRANGERS.length]} left className="mt-[min(2.5rem,9svh)] -ml-3 size-[min(6rem,22svh)] animate-pop" />
    </div>
  );
}

/** Shows up when nobody has been found for a while. The search goes on meanwhile. */
function Asleep() {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setQuiet(true), QUIET_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p role="status" className="min-h-14 text-center text-lg text-balance text-muted">
      {quiet && "Everyone's sleeping 😴 Come back in a couple of hours, it'll be more alive."}
    </p>
  );
}

/** Starts looking as soon as it opens. Voice asks for the microphone first. */
export function Meet({
  me,
  nickname,
  mode,
  accounts,
}: {
  me: string;
  nickname: string;
  mode: MatchMode;
  accounts: Accounts;
}) {
  const first: Stage = { at: mode === "voice" ? "asking" : "waiting" };
  const [stage, setStage] = useState(first);
  const searched = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = useEffectEvent(async (stopped: () => boolean) => {
    searched.current = true;
    const { data, error } = await call<string | null>("find_match", { mode });
    if (stopped()) return;
    if (error === "not_active") location.assign(BASE_PATH || "/");
    else if (data) {
      setError(null);
      setStage({ at: "matched", room: data });
    } else setError(error ? "Having trouble reaching Stroll. Still trying." : null);
  });

  const asking = stage.at === "asking";
  useEffect(() => {
    if (!asking) return;
    let stopped = false;
    // Ask now, so nobody is matched while the browser is still asking.
    const ask = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: captureOptions(micSettings()) });
        for (const track of stream.getTracks()) track.stop();
        if (!stopped) setStage({ at: "waiting" });
      } catch {
        if (!stopped) setStage({ at: "refused" });
      }
    };
    void ask();
    return () => {
      stopped = true;
    };
  }, [asking]);

  // Nobody yet, so the bot keeps them company. Not while Stroll can't be reached, as the search isn't running then.
  const waiting = stage.at === "waiting";
  const alone = waiting && !error;
  useEffect(() => {
    if (!alone || Date.now() - leftBot < BOT_AGAIN_MS) return;
    const timer = setTimeout(() => setStage({ at: "bot" }), BOT_MS);
    return () => clearTimeout(timer);
  }, [alone]);

  // The search goes on beside the bot, and a real person takes his place.
  const searching = waiting || stage.at === "bot";
  useEffect(() => {
    if (!searching) return;
    let stopped = false;
    const check = () => void look(() => stopped);
    const now = setTimeout(check);
    const stopTicking = every(POLL_MS, check); // Many wait in another tab.
    const stopListening = callOnClose("stop_matching");
    return () => {
      stopped = true;
      clearTimeout(now);
      stopTicking();
      stopListening();
    };
  }, [searching]);

  // Going to another page inside Stroll also has to stop the search or the match,
  // and start over if this page is shown again.
  const abandon = useEffectEvent(() => {
    if (searched.current) void call("stop_matching");
    searched.current = false;
    setStage(first);
  });
  useEffect(() => () => abandon(), []);

  async function next(room: string) {
    setBusy(true);
    const { error } = await call("leave_room", { room });
    setBusy(false);
    if (error) return setError(explain(error));
    setError(null);
    setStage({ at: "waiting" });
  }

  if (stage.at === "bot") {
    const leave = () => {
      leftBot = Date.now();
    };
    return (
      <QuietDude
        me={me}
        voice={mode === "voice"}
        actions={
          <div className="flex gap-2">
            <Link href="/" className={`${quiet} flex items-center`} onClick={leave}>
              Stop
            </Link>
            <button
              className={strong}
              onClick={() => {
                leave();
                setStage({ at: "waiting" });
              }}
            >
              Next
            </button>
          </div>
        }
      />
    );
  }

  if (stage.at === "matched") {
    return (
      <>
        <RoomView
          key={stage.room}
          roomId={stage.room}
          kind="match"
          me={me}
          voice={mode === "voice"}
          accounts={accounts}
          actions={
            <div className="flex gap-2">
              <Link href="/" className={`${quiet} flex items-center`}>
                Stop
              </Link>
              <button className={strong} disabled={busy} onClick={() => next(stage.room)}>
                Next
              </button>
            </div>
          }
          whenEnded={<p className="text-muted">Press Next to meet someone else.</p>}
        />
        {error && (
          <p role="alert" className="fixed inset-x-4 bottom-24 rounded-xl bg-curb p-4 text-center">
            {error}
          </p>
        )}
      </>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-[min(1.75rem,4svh)] px-4 py-[min(4rem,6svh)]">
      <Searching nickname={nickname} still={stage.at === "refused"} />
      {stage.at === "refused" ? (
        <>
          <p role="alert" className="text-center text-xl font-bold">
            Voice needs your microphone. Allow it in the address bar, then try again.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button className={strong} onClick={() => setStage({ at: "asking" })}>
              Try again
            </button>
            <Link href="/meet?by=text" className={`${quiet} flex items-center`}>
              Use text instead
            </Link>
            <Link href="/" className={`${quiet} flex items-center`}>
              Back
            </Link>
          </div>
        </>
      ) : (
        <>
          <div role="status">
            <h1 className="text-center text-3xl font-bold sm:text-4xl">
              {asking ? "Allow your microphone…" : "Looking for someone…"}
            </h1>
          </div>
          {error ? (
            <p role="alert" className="text-center text-alert">
              {error}
            </p>
          ) : (
            waiting && <Asleep />
          )}
          <Link href="/" className={`${quiet} flex items-center self-center`}>
            Stop looking
          </Link>
        </>
      )}
    </main>
  );
}
