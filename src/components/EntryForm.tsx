"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { AgeCheck } from "./AgeCheck";
import { Face } from "./Faces";
import { cleanNickname, NICKNAME_MAX } from "@/lib/nickname";

const SAMPLES = ["Juno", "Atlas", "Wren", "Otto", "Luna", "Moss", "Guy", "Fern", "Pip", "Nova", "Remy", "Koa"];

export function EntryForm() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [sample, setSample] = useState(0);
  const face = nickname.trim() || SAMPLES[sample];
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Until there's a nickname, show the kinds of faces people get.
  useEffect(() => {
    if (nickname.trim() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setSample((current) => (current + 1) % SAMPLES.length), 1400);
    return () => clearInterval(timer);
  }, [nickname]);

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
    if (busy) return;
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

  return (
    <form onSubmit={onSubmit} className="relative flex flex-col gap-4">
      <Face key={face} name={face} className="size-[min(5rem,10svh)] animate-pop self-center short:absolute short:-top-3 short:right-0 short:size-11" />
      <label className="flex flex-col gap-2">
        <span className="font-medium">Nickname</span>
        <input
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          maxLength={NICKNAME_MAX}
          autoComplete="off"
          required
          className="h-11 rounded-lg border border-line bg-pavement px-4 text-base"
        />
      </label>
      <AgeCheck checked={ageConfirmed} onChange={setAgeConfirmed} />
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <button
        aria-disabled={busy}
        className="h-11 rounded-lg bg-night px-6 font-bold text-white transition-colors hover:bg-night-soft aria-disabled:bg-curb aria-disabled:text-muted"
      >
        {busy ? "Entering…" : "Start strolling"}
      </button>
    </form>
  );
}
