"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { call } from "@/lib/call";
import { explain } from "@/lib/errors";
import { Bloom } from "./Bloom";
import type { Person } from "@/lib/types";

const REASONS = [
  "Harassment or threats",
  "Hate speech",
  "Sexual content I didn't agree to",
  "Seems to be under 18",
  "Spam or scam",
  "Something else",
];

/** Block or report someone. Mount it to open it. */
export function PersonDialog({
  person,
  roomId,
  blocked,
  friendship,
  onFriend,
  onBlockedChange,
  onClose,
}: {
  person: Person;
  roomId: string;
  blocked: boolean;
  /** "guest" when we have no account ourselves, null when adding friends isn't possible at all. */
  friendship: "none" | "sent" | "asked" | "friends" | "guest" | null;
  /** Sends or accepts a friend request. Returns what went wrong, or null. */
  onFriend: () => Promise<string | null>;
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

  const button = "h-12 rounded-full px-5 font-semibold disabled:opacity-60";
  const quiet = `${button} border border-edge hover:bg-edge`;
  const strong = `${button} bg-bloom text-soil hover:bg-bloom-bright`;

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
      aria-labelledby="person-name"
      className="m-auto max-h-[calc(100svh-2rem)] w-[min(26rem,calc(100svw-2rem))] rounded-[2rem] bg-bed text-petal backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-6">
        <Bloom name={person.nickname} className="size-20" />
        <h2 id="person-name" className="font-display text-2xl font-semibold break-words">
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
            {friendship === "guest" && <p>Register on the home page to add friends.</p>}
            <p className="text-mist">
              {blocked
                ? "You've blocked them. You don't see or hear them, and you won't be matched."
                : "Blocking hides them from you and stops you being matched. They aren't told."}
            </p>
            <button className={blocked ? strong : quiet} disabled={busy} onClick={toggleBlock}>
              {blocked ? "Unblock" : "Block"}
            </button>
            <button className={quiet} onClick={() => setStep("report")}>
              Report
            </button>
          </>
        )}

        {step === "report" && (
          <form onSubmit={report} className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-mist">What happened? The recent messages here are saved with your report.</legend>
              {REASONS.map((option) => (
                <label key={option} className="flex cursor-pointer items-center gap-3 py-1">
                  <input
                    type="radio"
                    name="reason"
                    required
                    checked={reason === option}
                    onChange={() => setReason(option)}
                    className="size-5 shrink-0 accent-bloom"
                  />
                  {option}
                </label>
              ))}
            </fieldset>
            <label className="flex flex-col gap-2">
              <span>Details</span>
              <span className="text-sm text-mist">Voice isn&apos;t recorded, so describe anything that was said aloud.</span>
              <textarea
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={900}
                rows={3}
                className="rounded-2xl border border-edge bg-soil px-4 py-3"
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
