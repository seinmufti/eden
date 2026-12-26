"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { call } from "@/lib/call";
import { explain } from "@/lib/errors";
import { Face } from "./Faces";
import type { Person } from "@/lib/types";

const REASONS = [
  "Harassment or threats",
  "Hate speech",
  "Sexual content I didn't agree to",
  "Seems to be under 18",
  "Spam or scam",
  "Something else",
];

/** Block, report or vote out someone. Mount it to open it. */
export function PersonDialog({
  person,
  roomId,
  blocked,
  friendship,
  canKick,
  onFriend,
  onMention,
  onBlockedChange,
  onClose,
}: {
  person: Person;
  roomId: string;
  blocked: boolean;
  /** Null when adding friends isn't possible at all. */
  friendship: "none" | "sent" | "asked" | "friends" | null;
  /** Whether the others here can vote them out. */
  canKick: boolean;
  /** Sends or accepts a friend request. Returns what went wrong, or null. */
  onFriend: () => Promise<string | null>;
  /** Left out where they can't be mentioned. */
  onMention?: () => void;
  onBlockedChange: (blocked: boolean) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<"menu" | "report" | "sent">("menu");
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function run(action: () => Promise<{ error: string | null }>, done: () => void) {
    setBusy(true);
    setError(null);
    const { error } = await action();
    setBusy(false);
    if (error) setError(explain(error));
    else done();
  }

  const toggleBlock = () =>
    run(
      () => call(blocked ? "unblock_person" : "block_person", { user: person.id }),
      () => {
        onBlockedChange(!blocked);
        onClose();
      },
    );

  function report(event: FormEvent) {
    event.preventDefault();
    const text = [reason, details.trim()].filter(Boolean).join(": ");
    void run(
      () => call("report_person", { user: person.id, room: roomId, reason: text }),
      () => setStep("sent"),
    );
  }

  const button = "h-11 rounded-lg px-5 font-semibold disabled:opacity-60";
  const quiet = `${button} border border-line hover:bg-curb`;
  const strong = `${button} bg-night text-white hover:bg-night-soft`;

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
      aria-labelledby="person-name"
      className="m-auto max-h-[calc(100svh-2rem)] w-[min(22rem,calc(100svw-2rem))] rounded-xl bg-paper text-ink backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-3 p-5">
        <Face name={person.nickname} className="size-14" />
        <h2 id="person-name" className="text-xl font-semibold break-words">
          {step === "report" ? `Report ${person.nickname}` : person.nickname}
        </h2>

        {step === "menu" && (
          <>
            {!blocked && (friendship === "none" || friendship === "asked") && (
              <button
                className={strong}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(await onFriend());
                  setBusy(false);
                }}
              >
                {friendship === "none" ? "Add friend" : "Accept friend request"}
              </button>
            )}
            {friendship === "sent" && <p role="status">Friend request sent.</p>}
            {friendship === "friends" && <p role="status">You&apos;re friends.</p>}
            {!blocked && onMention && (
              <button
                className={quiet}
                onClick={() => {
                  onClose();
                  onMention();
                }}
              >
                Mention
              </button>
            )}
            <button className={blocked ? strong : quiet} disabled={busy} onClick={toggleBlock}>
              {blocked ? "Unblock" : "Block"}
            </button>
            {canKick && (
              <button className={quiet} disabled={busy} onClick={() => run(() => call("start_kick", { room: roomId, user: person.id }), onClose)}>
                Vote to kick
              </button>
            )}
            <button className={quiet} onClick={() => setStep("report")}>
              Report
            </button>
          </>
        )}

        {step === "report" && (
          <form onSubmit={report} className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-muted">What happened? The recent messages here are saved with your report.</legend>
              {REASONS.map((option) => (
                <label key={option} className="flex cursor-pointer items-center gap-3 py-1">
                  <input
                    type="radio"
                    name="reason"
                    required
                    checked={reason === option}
                    onChange={() => setReason(option)}
                    className="size-5 shrink-0 accent-night"
                  />
                  {option}
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-2">
              <span>Details</span>
              <span className="text-sm text-muted">Voice isn&apos;t recorded, so describe anything that was said aloud.</span>
              <textarea
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={900}
                rows={3}
                className="rounded-xl border border-line bg-pavement px-4 py-3"
              />
            </label>
            <button className={strong} disabled={busy}>
              Send report
            </button>
          </form>
        )}

        {step === "sent" && (
          <>
            <p role="status">Report sent. Thanks for telling us.</p>
            {!blocked && (
              <button className={strong} disabled={busy} onClick={toggleBlock}>
                Block them too
              </button>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="text-alert">
            {error}
          </p>
        )}
        <button className={quiet} onClick={onClose}>
          {step === "sent" ? "Done" : "Cancel"}
        </button>
      </div>
    </dialog>
  );
}
