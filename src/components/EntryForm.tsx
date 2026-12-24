"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { Bloom } from "./Bloom";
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
    const problem = await enter().catch(() => "Can't reach Eden. Check your connection and try again.");
    if (problem) {
      setError(problem);
      setBusy(false);
    } else {
      router.refresh();
    }
  }

  const ready = nickname.trim() && ageConfirmed;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Bloom key={nickname} name={nickname} className="size-[min(5rem,20svh)] animate-pop self-center" />
      <label className="flex flex-col gap-2">
        <span className="font-medium">Nickname</span>
        <span className="text-sm text-mist">Every name grows its own flower.</span>
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          required
          className="h-11 rounded-full border border-edge bg-soil px-4 text-base"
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
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <button
        disabled={!ready || busy}
        className="h-11 rounded-full bg-bloom px-6 font-bold text-soil transition-colors hover:bg-bloom-bright disabled:cursor-not-allowed disabled:bg-edge disabled:text-mist"
      >
        {busy ? "Entering…" : "Enter Eden"}
      </button>
    </form>
  );
}
