"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { Face } from "./Faces";
import { cleanNickname, NICKNAME_MAX } from "@/lib/nickname";

export function EntryForm() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enter() {
    if (!cleanNickname(nickname)) {
      return "Pick a nickname with at least 2 characters, including a letter or number.";
    }
    const response = await fetch(`${BASE_PATH}/api/enter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nickname, ageConfirmed }),
    });
    if (response.ok) return null;
    const body = await response.json().catch(() => null);
    return (body?.error as string) ?? "Something went wrong. Try again in a moment.";
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const problem = await enter().catch(() => "Can't reach Stroll. Check your connection and try again.");
    if (problem) {
      setError(problem);
      setBusy(false);
    } else {
      router.refresh();
    }
  }

  const ready = nickname.trim() && ageConfirmed;

  return (
    <form onSubmit={onSubmit} className="relative flex flex-col gap-4">
      <Face key={nickname} name={nickname} className="size-[min(5rem,10svh)] animate-pop self-center short:absolute short:top-0 short:right-0 short:size-11" />
      <label className="flex flex-col gap-2">
        <span className="font-medium">Nickname</span>
        <span className="text-sm text-muted short:pr-13">Every name gets its own face.</span>
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          required
          className="h-11 rounded-lg border border-line bg-pavement px-4 text-base"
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
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <button
        disabled={!ready || busy}
        className="h-11 rounded-lg bg-night px-6 font-bold text-white transition-colors hover:bg-night-soft disabled:cursor-not-allowed disabled:bg-curb disabled:text-muted"
      >
        {busy ? "Entering…" : "Start strolling"}
      </button>
    </form>
  );
}
