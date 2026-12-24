"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { explain } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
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
  onBlockedChange,
  onClose,
}: {
  person: Person;
  roomId: string;
  blocked: boolean;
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

  async function run(action: () => PromiseLike<{ error: { message: string } | null }>, done: () => void) {
    setBusy(true);
    setError(null);
    const { error } = await action();
    setBusy(false);
    if (error) setError(explain(error));
    else done();
  }

  const toggleBlock = () =>
    run(
      () => createClient().rpc(blocked ? "unblock_person" : "block_person", { p_user: person.id }),
      () => {
        onBlockedChange(!blocked);
        onClose();
      },
    );

  function report(event: FormEvent) {
    event.preventDefault();
    const text = [reason, details.trim()].filter(Boolean).join(": ");
    void run(
      () => createClient().rpc("report_person", { p_user: person.id, p_room: roomId, p_reason: text }),
      () => setStep("sent"),
    );
  }

  const button = "h-12 rounded-lg px-5 font-semibold disabled:opacity-60";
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
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-bed text-petal backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-4 p-6">
        <h2 id="person-name" className="font-display text-2xl font-semibold break-words">
          {step === "report" ? `Report ${person.nickname}` : person.nickname}
        </h2>

        {step === "menu" && (
          <>
            <p className="text-mist">
              {blocked
                ? "You've blocked them. You don't see or hear them, and you won't be matched."
                : "Blocking hides them from you and stops you being matched. They aren't told."}
            </p>
            <button className={strong} disabled={busy} onClick={toggleBlock}>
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
              <legend className="mb-2 text-mist">What happened? Moderators also get a copy of the recent messages here.</legend>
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
                className="rounded-lg border border-edge bg-soil px-4 py-3"
              />
            </label>
            <button className={strong} disabled={busy}>
              Send report
            </button>
          </form>
        )}

        {step === "sent" && (
          <>
            <p role="status">Report sent. A moderator will look at it.</p>
            {!blocked && (
              <button className={strong} disabled={busy} onClick={toggleBlock}>
                Block them too
              </button>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="text-bloom">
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
