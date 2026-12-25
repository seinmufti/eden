"use client";

import { useRef, useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { explain } from "@/lib/errors";
import { FeedbackIcon } from "./icons";

const button = "h-11 flex-1 rounded-lg px-5 text-base font-semibold";

export function Feedback() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await fetch(`${BASE_PATH}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    })
      .then(async (response) => (response.ok ? null : ((await response.json()).error as string)))
      .catch(() => "offline");
    setBusy(false);
    if (problem) return setError(explain(problem));
    setText("");
    setSent(true);
  }

  return (
    <>
      <button
        onClick={() => {
          setSent(false);
          dialog.current?.showModal();
        }}
        aria-label="Feedback"
        className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-2 text-sm font-semibold hover:bg-curb sm:px-3"
      >
        <FeedbackIcon className="size-5" />
        <span className="max-sm:hidden">Feedback</span>
      </button>
      <dialog
        ref={dialog}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        aria-labelledby="feedback-title"
        className="m-auto w-[min(28rem,calc(100svw-2rem))] rounded-xl bg-paper text-base font-normal text-ink backdrop:bg-black/60"
      >
        {sent ? (
          <div className="flex flex-col gap-4 p-5">
            <h2 id="feedback-title" className="text-xl font-bold">
              Thank you!
            </h2>
            <p role="status">Your feedback was sent.</p>
            <button onClick={() => dialog.current?.close()} className={`${button} flex-none bg-night text-white hover:bg-night-soft`}>
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={send} className="flex flex-col gap-4 p-5">
            <h2 id="feedback-title" className="text-xl font-bold">
              What would make Stroll better?
            </h2>
            <textarea
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-labelledby="feedback-title"
              maxLength={2000}
              rows={5}
              dir="auto"
              autoFocus
              required
              className="resize-none rounded-xl border border-line bg-pavement px-4 py-3"
            />
            {error && (
              <p role="alert" className="text-alert">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => dialog.current?.close()} className={`${button} border border-line hover:bg-curb`}>
                Cancel
              </button>
              <button aria-disabled={busy} className={`${button} bg-night text-white hover:bg-night-soft aria-disabled:opacity-60`}>
                Send
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
