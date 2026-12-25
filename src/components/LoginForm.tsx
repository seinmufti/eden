"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { field, PasswordField, SubmitButton } from "./fields";

export function LoginForm({ onForgot }: { onForgot: () => void }) {
  const router = useRouter();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`${BASE_PATH}/api/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login, password }),
      });
      if (response.ok) return router.refresh();
      setError((await response.json()).error);
    } catch {
      setError("Can't reach Stroll. Check your connection and try again.");
    }
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <h2 className="text-xl leading-tight font-bold">Log in</h2>
      <label className="flex flex-col gap-2">
        <span className="font-medium">Username or email</span>
        <input
          value={login}
          onChange={(event) => setLogin(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          required
          className={field}
        />
      </label>
      <PasswordField value={password} onChange={setPassword} />
      {error && (
        <p role="alert" className="text-alert">
          {error}
        </p>
      )}
      <SubmitButton busy={busy}>Log in</SubmitButton>
      <button type="button" onClick={onForgot} className="self-center underline">
        Forgot your password?
      </button>
    </form>
  );
}
