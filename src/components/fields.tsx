"use client";

import { useState } from "react";
import { PASSWORD_MAX, PASSWORD_MIN, PASSWORD_RULE } from "@/lib/username";
import { EyeIcon } from "./icons";

export const field = "h-11 w-full rounded-lg border border-line bg-pavement px-4 text-base";

export function PasswordField({
  value,
  onChange,
  fresh = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Being chosen now, rather than typed to log in. */
  fresh?: boolean;
  autoFocus?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="password" className="font-medium">
        Password
      </label>
      <div className="relative">
        <input
          id="password"
          type={shown ? "text" : "password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={fresh ? "new-password" : "current-password"}
          aria-describedby={fresh ? "password-rule" : undefined}
          minLength={fresh ? PASSWORD_MIN : undefined}
          maxLength={PASSWORD_MAX}
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={autoFocus}
          required
          className={`${field} pr-13`}
        />
        <button
          type="button"
          aria-label={shown ? "Hide password" : "Show password"}
          title={shown ? "Hide password" : "Show password"}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-1 right-1 flex w-10 items-center justify-center rounded-md hover:bg-curb"
        >
          <EyeIcon off={shown} className="size-5" />
        </button>
      </div>
      {fresh && (
        <p id="password-rule" className="text-sm text-muted">
          {PASSWORD_RULE}
        </p>
      )}
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: string }) {
  return (
    <button
      aria-disabled={busy}
      className="h-11 rounded-lg bg-night px-6 font-bold text-white transition-colors hover:bg-night-soft aria-disabled:bg-curb aria-disabled:text-muted"
    >
      {busy ? "One moment…" : children}
    </button>
  );
}
