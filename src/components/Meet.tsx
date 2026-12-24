"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { explain } from "@/lib/errors";
import { leaveOnClose } from "@/lib/leave";
import { createClient } from "@/lib/supabase/client";
import type { MatchMode } from "@/lib/types";
import { useMyChannel } from "@/lib/useMyChannel";
import { RoomView } from "./RoomView";

const POLL_MS = 3000;
const MAX_INTERESTS = 5;

const strong = "h-12 rounded-lg bg-bloom px-5 font-semibold text-soil hover:bg-bloom-bright disabled:opacity-60";
const quiet = "h-12 rounded-lg border border-edge px-5 font-semibold hover:bg-edge disabled:opacity-60";

type Stage = { at: "start" } | { at: "waiting" } | { at: "matched"; room: string };

export function Meet({ me }: { me: string }) {
  const [stage, setStage] = useState<Stage>({ at: "start" });
  const [mode, setMode] = useState<MatchMode>("voice");
  const [interests, setInterests] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matchedSignals, setMatchedSignals] = useState(0);

  const look = useEffectEvent(async (stopped: () => boolean) => {
    const { data, error } = await createClient().rpc("find_match", {
      p_mode: mode,
      p_interests: interests.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, MAX_INTERESTS),
    });
    if (stopped()) return;
    if (error?.message === "not_active") location.assign(BASE_PATH || "/");
    else if (data) {
      setError(null);
      setStage({ at: "matched", room: data });
    } else setError(error ? "Having trouble reaching Eden. Still trying." : null);
  });

  const waiting = stage.at === "waiting";
  useEffect(() => {
    if (!waiting) return;
    let stopped = false;
    const check = () => void look(() => stopped);
    check();
    const timer = setInterval(check, POLL_MS);
    const stopListening = leaveOnClose({ waiting: true });
    return () => {
      stopped = true;
      clearInterval(timer);
      stopListening();
    };
  }, [waiting, matchedSignals]);

  // Told at once when someone picks us, even if this tab's timers are slowed.
  useMyChannel(me, () => setMatchedSignals((count) => count + 1));

  // Going to another page inside Eden also has to stop the search or the match.
  const abandon = useEffectEvent(() => {
    if (stage.at === "waiting") void createClient().rpc("stop_matching").then();
    if (stage.at === "matched") void createClient().rpc("leave_room", { p_room: stage.room }).then();
  });
  useEffect(() => () => abandon(), []);

  async function start() {
    setError(null);
    if (mode === "voice") {
      setBusy(true);
      try {
        // Ask now, so nobody is matched while the browser is still asking.
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
    const { error } = await createClient().rpc("leave_room", { p_room: room });
    setBusy(false);
    if (error) return setError(explain(error));
    setError(null);
    setStage(then);
  }

  async function cancel() {
    setStage({ at: "start" });
    const supabase = createClient();
    const { data: room } = await supabase.rpc("stop_matching");
    if (room) await supabase.rpc("leave_room", { p_room: room });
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
          actions={
            <div className="flex gap-2">
              {stop}
              {next}
            </div>
          }
          whenEnded={<p className="text-mist">Press Next to meet someone else.</p>}
        />
        {error && (
          <p role="alert" className="fixed inset-x-4 bottom-24 rounded-lg bg-edge p-4 text-center">
            {error}
          </p>
        )}
      </>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-8 px-6 py-16">
      {waiting ? (
        <>
          <div role="status" className="flex flex-col gap-3">
            <h1 className="font-display text-4xl font-semibold">Looking for someone…</h1>
            <p className="text-lg text-mist">
              {mode === "voice" ? "Your mic turns on when you're matched." : "This page changes as soon as someone turns up."}
            </p>
          </div>
          {error && (
            <p role="alert" className="text-bloom">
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
          <div className="flex flex-col gap-3">
            <h1 className="font-display text-4xl font-semibold">Meet someone</h1>
            <p className="text-lg text-mist">You&apos;ll be paired with one stranger. Press Next whenever you like.</p>
          </div>
          <fieldset className="grid grid-cols-2 gap-3">
            <legend className="mb-2 font-medium">How do you want to talk?</legend>
            {(["voice", "text"] as const).map((option) => (
              <label
                key={option}
                className="flex h-14 cursor-pointer items-center gap-3 rounded-lg border border-edge px-4 has-checked:border-bloom has-checked:bg-bed"
              >
                <input
                  type="radio"
                  name="mode"
                  checked={mode === option}
                  onChange={() => setMode(option)}
                  className="size-5 accent-bloom"
                />
                {option === "voice" ? "Voice" : "Text"}
              </label>
            ))}
          </fieldset>
          <label className="flex flex-col gap-2">
            <span className="font-medium">Interests (optional)</span>
            <span className="text-mist">Up to five, separated by commas. People who share one are matched first.</span>
            <input
              value={interests}
              onChange={(event) => setInterests(event.target.value)}
              maxLength={140}
              placeholder="music, football"
              className="h-12 rounded-lg border border-edge bg-bed px-4 placeholder:text-mist"
            />
          </label>
          {error && (
            <p role="alert" className="text-bloom">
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
