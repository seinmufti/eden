"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { call, callOnClose } from "@/lib/call";
import { explain } from "@/lib/errors";
import { captureOptions, micSettings } from "@/lib/mic";
import type { MatchCounts, MatchMode } from "@/lib/types";
import { Stroller } from "./Bloom";
import { RoomView, type Accounts } from "./RoomView";

const POLL_MS = 3000;
const COUNT_MS = 5000;
const MAX_INTERESTS = 5;

const strong = "h-12 rounded-full bg-bloom px-6 font-bold text-soil hover:bg-bloom-bright disabled:opacity-60";
const quiet = "h-12 rounded-full border border-edge px-5 font-semibold hover:bg-edge disabled:opacity-60";

type Stage = { at: "start" } | { at: "waiting" } | { at: "matched"; room: string };

const STRANGERS = ["wren", "poppy", "atlas", "juno", "sage", "echo", "fable", "onyx", "clover", "rio"];

/** How many others are searching or chatting, or null until known. */
function useCounts(enabled: boolean) {
  const [counts, setCounts] = useState<MatchCounts | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const { data } = await call<MatchCounts>("match_counts");
      if (!stopped && data) setCounts(data);
    };
    void check();
    const timer = setInterval(check, COUNT_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [enabled]);
  return counts;
}

function Count({ counts, mode }: { counts: MatchCounts | null; mode: MatchMode }) {
  if (!counts) return <>&nbsp;</>;
  const { searching, chatting } = counts[mode];
  return (
    <>
      {searching} searching{chatting > 0 && `, ${chatting} chatting`}
    </>
  );
}

/** You out for a walk, with company that keeps changing until someone turns up. */
function Searching({ nickname }: { nickname: string }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setTurn((current) => current + 1), 1500);
    return () => clearInterval(timer);
  }, []);
  return (
    <div>
      <div className="flex items-end gap-3 pl-2">
        <Stroller name={nickname} walking className="h-[min(13rem,30svh)]" />
        <Stroller name={STRANGERS[turn % STRANGERS.length]} walking className="h-[min(13rem,30svh)] opacity-50" />
      </div>
      <svg viewBox="0 0 464 8" aria-hidden="true" className="mt-1 w-full text-edge">
        <path d="M4 4H460" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray="24 20" className="animate-path" />
      </svg>
    </div>
  );
}

export function Meet({
  me,
  nickname,
  voice,
  accounts,
}: {
  me: string;
  nickname: string;
  voice: boolean;
  accounts: Accounts;
}) {
  const [stage, setStage] = useState<Stage>({ at: "start" });
  const [mode, setMode] = useState<MatchMode>(voice ? "voice" : "text");
  const [interests, setInterests] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const look = useEffectEvent(async (stopped: () => boolean) => {
    const { data, error } = await call<string | null>("find_match", {
      mode,
      interests: interests.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, MAX_INTERESTS),
    });
    if (stopped()) return;
    if (error === "not_active") location.assign(BASE_PATH || "/");
    else if (data) {
      setError(null);
      setStage({ at: "matched", room: data });
    } else setError(error ? "Having trouble reaching Stroll. Still trying." : null);
  });

  const counts = useCounts(stage.at === "start");
  const waiting = stage.at === "waiting";
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    const check = () => void look(() => stopped);
    check();
    const timer = setInterval(check, POLL_MS);
    const stopListening = callOnClose("stop_matching");
    return () => {
      stopped = true;
      clearInterval(timer);
      stopListening();
    };
  }, [waiting]);

  // Going to another page inside Stroll also has to stop the search or the match.
  const abandon = useEffectEvent(() => {
    if (stage.at === "waiting") void call("stop_matching");
    if (stage.at === "matched") void call("leave_room", { room: stage.room });
  });
  useEffect(() => () => abandon(), []);

  async function start() {
    setError(null);
    if (mode === "voice") {
      setBusy(true);
      try {
        // Ask now, so nobody is matched while the browser is still asking.
        const stream = await navigator.mediaDevices.getUserMedia({ audio: captureOptions(micSettings()) });
        for (const track of stream.getTracks()) track.stop();
      } catch {
        setError("Voice needs your microphone. Allow it in the address bar, or choose text instead.");
        return;
      } finally {
        setBusy(false);
      }
    }
    setStage({ at: "waiting" });
  }

  async function finish(room: string, then: Stage) {
    setBusy(true);
    const { error } = await call("leave_room", { room });
    setBusy(false);
    if (error) return setError(explain(error));
    setError(null);
    setStage(then);
  }

  async function cancel() {
    setStage({ at: "start" });
    await call("stop_matching");
  }

  if (stage.at === "matched") {
    const next = (
      <button className={strong} disabled={busy} onClick={() => finish(stage.room, { at: "waiting" })}>
        Next
      </button>
    );
    const stop = (
      <button className={quiet} disabled={busy} onClick={() => finish(stage.room, { at: "start" })}>
        Stop
      </button>
    );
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
              {stop}
              {next}
            </div>
          }
          whenEnded={<p className="text-mist">Press Next to meet someone else.</p>}
        />
        {error && (
          <p role="alert" className="fixed inset-x-4 bottom-24 rounded-3xl bg-edge p-4 text-center">
            {error}
          </p>
        )}
      </>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-[min(2rem,4svh)] px-6 py-[min(4rem,6svh)]">
      {waiting ? (
        <>
          <Searching nickname={nickname} />
          <div role="status" className="flex flex-col gap-3">
            <h1 className="font-display text-5xl font-extrabold">Looking for someone…</h1>
            <p className="text-lg text-mist">
              {mode === "voice" ? "Your mic turns on when you're matched." : "This page changes as soon as someone turns up."}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-alert">
              {error}
            </p>
          )}
          <button className={`${quiet} self-start`} onClick={cancel}>
            Stop looking
          </button>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void start();
          }}
          className="flex flex-col gap-8"
        >
          <h1 className="font-display text-5xl font-extrabold">Meet someone</h1>
          {!voice && (
            <p className="text-mist">
              <Count counts={counts} mode="text" />
            </p>
          )}
          {voice && (<fieldset className="grid grid-cols-2 gap-3">
            <legend className="mb-2 font-medium">How do you want to talk?</legend>
            {(["voice", "text"] as const).map((option) => (
              <label
                key={option}
                className="flex min-h-20 cursor-pointer items-center gap-3 rounded-3xl border-2 border-edge px-4 py-3 sm:px-5 has-checked:border-bloom has-checked:bg-bed"
              >
                <input
                  type="radio"
                  name="mode"
                  checked={mode === option}
                  onChange={() => setMode(option)}
                  className="size-5 shrink-0 accent-bloom"
                />
                <span>
                  <span className="block text-lg font-semibold">{option === "voice" ? "Voice" : "Text"}</span>
                  <span className="block text-sm text-mist tabular-nums">
                    <Count counts={counts} mode={option} />
                  </span>
                </span>
              </label>
            ))}
          </fieldset>)}
          <label className="flex flex-col gap-2">
            <span className="font-medium">Interests (optional)</span>
            <span className="text-mist">Up to five, separated by commas. People who share one are matched first.</span>
            <input
              value={interests}
              onChange={(event) => setInterests(event.target.value)}
              maxLength={140}
              placeholder="music, football"
              className="h-12 rounded-full border border-edge bg-bed px-5 placeholder:text-mist"
            />
          </label>
          {error && (
            <p role="alert" className="text-alert">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <button className={`${strong} flex-1`} disabled={busy}>
              {busy ? "Allow your microphone…" : "Find someone"}
            </button>
            <Link href="/" className={`${quiet} flex items-center`}>
              Back
            </Link>
          </div>
        </form>
      )}
    </main>
  );
}
