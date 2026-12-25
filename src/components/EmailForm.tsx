"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { toUsername, USERNAME_MAX, USERNAME_MIN, USERNAME_RULE } from "@/lib/username";
import { AgeCheck } from "./AgeCheck";
import { Face } from "./Faces";

type Step = "email" | "code" | "username";

const field = "h-11 rounded-lg border border-line bg-pavement px-4 text-base";

/** Registers or logs in with a code sent by email. A guest's nickname is offered as their username. */
export function EmailForm({ nickname = "" }: { nickname?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [username, setUsername] = useState(() => toUsername(nickname));
  const [guest, setGuest] = useState(false);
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
      if (response.ok) return answer as { needsUsername?: boolean; guest?: boolean; done?: boolean };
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
    if (busy) return;
    if (step === "email") {
      if (await post({ email })) setStep("code");
      return;
    }
    if (step === "username" && username.length < USERNAME_MIN) return setError(USERNAME_RULE);
    const answer = await post(step === "code" ? { email, code } : { email, code, username, ageConfirmed });
    if (answer?.needsUsername) {
      setGuest(Boolean(answer.guest));
      setStep("username");
    }
    if (answer?.done) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {step === "email" && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">Email</span>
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
      {step === "username" && (
        <>
          <Face key={username} name={username} className="size-[min(5rem,20svh)] animate-pop self-center" />
          <label className="flex flex-col gap-2">
            <span className="font-medium">Username</span>
            <input
              value={username}
              onChange={(event) => setUsername(toUsername(event.target.value))}
              maxLength={USERNAME_MAX}
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="username"
              autoFocus
              required
              className={field}
            />
          </label>
          {!guest && (
            <AgeCheck checked={ageConfirmed} onChange={setAgeConfirmed} />
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <button
        aria-disabled={busy}
        className="h-11 rounded-lg bg-night px-6 font-bold text-white transition-colors hover:bg-night-soft aria-disabled:bg-curb aria-disabled:text-muted"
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
