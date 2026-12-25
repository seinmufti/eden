"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { NICKNAME_MAX } from "@/lib/nickname";
import { Face } from "./Faces";

type Step = "email" | "code" | "nickname";

const field = "h-11 rounded-lg border border-line bg-pavement px-4 text-base";

/** Registers or logs in with a code sent by email. */
export function EmailForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [nickname, setNickname] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function post(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${BASE_PATH}/api/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const answer = await response.json();
      if (response.ok) return answer as { needsNickname?: boolean; done?: boolean };
      setError(answer.error);
    } catch {
      setError("Can't reach Stroll. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (step === "email") {
      if (await post({ email })) setStep("code");
      return;
    }
    const answer = await post(step === "code" ? { email, code } : { email, code, nickname, ageConfirmed });
    if (answer?.needsNickname) setStep("nickname");
    if (answer?.done) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {step === "email" && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">Email</span>
          <span className="text-sm text-muted">We&apos;ll send you a code. No password needed.</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            maxLength={254}
            required
            className={field}
          />
        </label>
      )}
      {step === "code" && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">Code</span>
          <span className="text-sm break-words text-muted">Sent to {email}. Check your spam folder too.</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            autoFocus
            required
            className={`${field} text-center text-xl font-bold tracking-[0.3em]`}
          />
        </label>
      )}
      {step === "nickname" && (
        <>
          <Face key={nickname} name={nickname} className="size-[min(5rem,20svh)] animate-pop self-center" />
          <label className="flex flex-col gap-2">
            <span className="font-medium">Nickname</span>
            <span className="text-sm text-muted">You&apos;re new here. What should people call you?</span>
            <input
              value={nickname}
              onChange={(event) => setNickname(event.target.value)}
              maxLength={NICKNAME_MAX}
              autoComplete="off"
              autoFocus
              required
              className={field}
            />
          </label>
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(event) => setAgeConfirmed(event.target.checked)}
              required
              className="size-5 shrink-0 accent-night"
            />
            <span>I&apos;m 18 or older</span>
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className="h-11 rounded-lg bg-night px-6 font-bold text-white transition-colors hover:bg-night-soft disabled:bg-curb disabled:text-muted"
      >
        {busy ? "One moment…" : step === "email" ? "Send code" : step === "code" ? "Continue" : "Create account"}
      </button>
      {step === "code" && (
        <button
          type="button"
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
          }}
          className="self-center underline"
        >
          Use another email or get a new code
        </button>
      )}
    </form>
  );
}
