"use client";

import { useState } from "react";
import { EmailForm } from "./EmailForm";
import { EntryForm } from "./EntryForm";

const WAYS = { guest: "Guest", email: "Log in or register" };

/** The two ways in. Only the guest one is shown until email is set up. */
export function Entrance({ email }: { email: boolean }) {
  const [way, setWay] = useState<keyof typeof WAYS>("guest");
  if (!email) return <EntryForm />;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 rounded-xl bg-pavement p-1">
        {(Object.keys(WAYS) as (keyof typeof WAYS)[]).map((option) => (
          <button
            key={option}
            aria-pressed={way === option}
            onClick={() => setWay(option)}
            className="h-9 flex-auto rounded-lg px-3 text-sm font-semibold whitespace-nowrap aria-pressed:bg-ink aria-pressed:text-white"
          >
            {WAYS[option]}
          </button>
        ))}
      </div>
      {way === "email" && <p className="text-sm text-muted">Keep your nickname and friends on any device.</p>}
      {way === "guest" ? <EntryForm /> : <EmailForm />}
    </div>
  );
}
