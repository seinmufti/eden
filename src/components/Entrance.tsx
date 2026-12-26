"use client";

import { useState } from "react";
import { EmailForm } from "./EmailForm";
import { EntryForm } from "./EntryForm";
import { LoginForm } from "./LoginForm";

const WAYS = { guest: "Guest", login: "Log in", register: "Register" };
type Way = keyof typeof WAYS;

/** The ways in. Newcomers can only be guests until email is set up. A guest who wants an account passes their nickname. */
export function Entrance({ email, nickname }: { email: boolean; nickname?: string }) {
  const [way, setWay] = useState<Way>(nickname === undefined ? "guest" : "register");
  const [forgot, setForgot] = useState(false);
  if (!email) return <EntryForm />;
  const ways: Way[] = nickname === undefined ? ["guest", "login", "register"] : ["register", "login"];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-1 rounded-xl bg-pavement p-1">
        {ways.map((option) => (
          <button
            key={option}
            aria-pressed={way === option}
            onClick={() => {
              setWay(option);
              setForgot(false);
            }}
            className="h-9 flex-1 rounded-lg px-2 text-sm font-semibold whitespace-nowrap aria-pressed:bg-ink aria-pressed:text-white"
          >
            {WAYS[option]}
          </button>
        ))}
      </div>
      {way === "guest" && (
        <>
          <EntryForm />
          <p className="text-center text-sm text-balance text-muted">
            You can add friends as a guest. To keep them if you log out or clear your cookies,{" "}
            <button onClick={() => setWay("register")} className="underline">
              create an account
            </button>
            .
          </p>
        </>
      )}
      {way === "register" && <EmailForm key="register" title="Create a new account" nickname={nickname} />}
      {way === "login" &&
        (forgot ? <EmailForm key="forgot" title="Reset your password" /> : <LoginForm onForgot={() => setForgot(true)} />)}
    </div>
  );
}
