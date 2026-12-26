"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { onUpdate, updateNow, type Update } from "@/lib/updating";
import { Face } from "./Faces";

const SPREAD_MS = 3_000; // So not everyone comes back in the same instant.

function timeLeft(seconds: number) {
  if (seconds <= 5) return "Almost done…";
  if (seconds > 90) return `About ${Math.ceil(seconds / 60)} minutes left`;
  return `About ${Math.ceil(seconds / 5) * 5} seconds left`;
}

function Screen({ update }: { update: Update }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(update.began);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal(); // Above everything, also another dialog.
    return () => element.close();
  }, []);

  useEffect(() => {
    const ticking = setInterval(() => setNow(Date.now()), 1000);
    const over = setTimeout(() => location.reload(), update.ends - Date.now() + Math.random() * SPREAD_MS);
    return () => {
      clearInterval(ticking);
      clearTimeout(over);
    };
  }, [update]);

  const left = Math.max(0, Math.ceil((update.ends - now) / 1000));
  const done = Math.min(100, Math.max(0, ((now - update.began) / (update.ends - update.began)) * 100));
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => event.preventDefault()}
      aria-labelledby="updating"
      className="m-0 h-svh max-h-none w-full max-w-none bg-night text-white"
    >
      <div className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center gap-6 px-6 text-center">
        <div aria-hidden="true" className="flex">
          <Face name="mint826" className="size-20 animate-bob" />
          <Face name="pink6027" left className="mt-8 -ml-3 size-20 animate-bob [animation-delay:-0.9s]" />
        </div>
        <h1 id="updating" className="text-3xl font-bold text-balance">
          Updates are on the way
        </h1>
        <div role="progressbar" aria-label="Update" aria-valuenow={Math.round(done)} className="h-3 w-full overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-mint transition-[width] duration-1000 ease-linear" style={{ width: `${done}%` }} />
        </div>
        <p className="tabular-nums">{timeLeft(left)}</p>
      </div>
    </dialog>
  );
}

/** Covers Stroll while it is being updated, then loads the new version. */
export function UpdateScreen() {
  const update = useSyncExternalStore(onUpdate, updateNow, () => null);
  return update && <Screen update={update} />;
}
