"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { Stroller } from "./Bloom";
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
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <Stroller key={nickname} name={nickname} className="h-[min(10rem,24svh)] animate-pop self-center" />
      <label className="flex flex-col gap-2">
        <span className="font-medium">Nickname</span>
        <span className="text-mist">Every name gets its own walker.</span>
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          required
          className="h-12 rounded-full border border-edge bg-soil px-5 text-lg"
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
        className="h-14 rounded-full bg-bloom px-6 text-lg font-bold text-soil transition-colors hover:bg-bloom-bright disabled:cursor-not-allowed disabled:bg-edge disabled:text-mist"
      >
        {busy ? "Entering…" : "Start strolling"}
      </button>
    </form>
  );
}
