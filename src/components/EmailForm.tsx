"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { toUsername, USERNAME_MAX, USERNAME_MIN, USERNAME_RULE } from "@/lib/username";
import { AgeCheck } from "./AgeCheck";
import { Face } from "./Faces";
import { field, PasswordField, SubmitButton } from "./fields";

/** "account" is for a new address, "password" for one that already has an account. */
type Step = "email" | "code" | "account" | "password";
type Answer = { sent?: boolean; next?: "account" | "password"; guest?: boolean; username?: string; done?: boolean };

/** Checks an email address with a code, then asks for a username and password, or only a new
 * password if it has an account. A guest's nickname is offered as their username. */
export function EmailForm({ title, nickname = "" }: { title: string; nickname?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [username, setUsername] = useState(() => toUsername(nickname));
  const [password, setPassword] = useState("");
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
      if (response.ok) return answer as Answer;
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
    if (step === "account" && username.length < USERNAME_MIN) return setError(USERNAME_RULE);
    const answer = await post(
      step === "code"
        ? { email, code }
        : { email, code, password, ...(step === "account" && { username, ageConfirmed }) },
    );
    if (answer?.next) {
      setGuest(Boolean(answer.guest));
      if (answer.username) setUsername(answer.username);
      setStep(answer.next);
    }
    if (answer?.done) router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <h2 className="text-xl leading-tight font-bold">
        {step === "account" ? "Create a new account" : step === "password" ? "Choose a new password" : title}
      </h2>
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
      {step === "password" && (
        <>
          <input type="hidden" name="username" autoComplete="username" value={username} />
          <p className="flex items-center gap-3 font-semibold">
            <Face name={username} className="size-10" />
            {username}
          </p>
          <PasswordField value={password} onChange={setPassword} fresh autoFocus />
        </>
      )}
      {step === "account" && (
        <>
          <Face key={username} name={username} className="size-[min(4.5rem,10svh)] animate-pop self-center" />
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
          <PasswordField value={password} onChange={setPassword} fresh />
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
      <SubmitButton busy={busy}>
        {{ email: "Send code", code: "Continue", account: "Create account", password: "Save and log in" }[step]}
      </SubmitButton>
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
