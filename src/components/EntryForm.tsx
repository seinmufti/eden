"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { cleanNickname, NICKNAME_MAX } from "@/lib/nickname";
import { createClient } from "@/lib/supabase/client";
import { Turnstile } from "./Turnstile";

export function EntryForm({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [needsCheck, setNeedsCheck] = useState(!signedIn);
  const [token, setToken] = useState<string | null>(null);
  const [checkRound, setCheckRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enter() {
    if (!cleanNickname(nickname)) {
      return "Pick a nickname with at least 2 characters, including a letter or number.";
    }
    if (needsCheck) {
      const { error } = await createClient().auth.signInAnonymously({
        options: { captchaToken: token! },
      });
      if (error) {
        setToken(null);
        setCheckRound((round) => round + 1);
        return error.status === 429
          ? "Too many people are entering from your network. Try again in a few minutes."
          : "We couldn't let you in. Wait for the check to finish and try again.";
      }
      setNeedsCheck(false);
    }
    const response = await fetch(`${BASE_PATH}/api/enter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ageConfirmed }),
    });
    if (response.ok) return null;
    if (response.status === 401) setNeedsCheck(true);
    const body = await response.json().catch(() => null);
    return (body?.error as string) ?? "Something went wrong. Try again in a moment.";
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const problem = await enter().catch(() => "Can't reach Eden. Check your connection and try again.");
    if (problem) {
      setError(problem);
      setBusy(false);
    } else {
      router.refresh();
    }
  }

  const ready = nickname.trim() && ageConfirmed && (!needsCheck || token);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2">
        <span className="font-medium">Nickname</span>
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          required
          className="h-12 rounded-lg border border-edge bg-soil px-4 text-base"
        />
      </label>
      <label className="flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={ageConfirmed}
          onChange={(event) => setAgeConfirmed(event.target.checked)}
          required
          className="size-5 shrink-0 accent-bloom"
        />
        <span>I&apos;m 18 or older</span>
      </label>
      {needsCheck && <Turnstile key={checkRound} onToken={setToken} />}
      {error && (
        <p role="alert" className="text-bloom">
          {error}
        </p>
      )}
      <button
        disabled={!ready || busy}
        className="h-12 rounded-lg bg-bloom px-6 font-semibold text-soil transition-colors hover:bg-bloom-bright disabled:cursor-not-allowed disabled:bg-edge disabled:text-mist"
      >
        {busy ? "Entering…" : "Enter Eden"}
      </button>
    </form>
  );
}
