"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { call } from "@/lib/call";
import type { Friends } from "@/lib/types";
import type { Accounts } from "./RoomView";

const button = "h-11 flex-1 rounded-lg px-5 text-base font-semibold disabled:opacity-60";

/** Guests are asked first, because they can't come back to the same nickname. */
export function LogOut({ accounts }: { accounts: Accounts }) {
  const guest = accounts !== "member";
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [friends, setFriends] = useState(0);

  async function ask() {
    setBusy(true);
    const { data } = await call<Friends>("my_friends");
    setFriends(data?.friends.length ?? 0);
    setBusy(false);
    dialog.current?.showModal();
  }

  async function logOut() {
    setBusy(true);
    setFailed(false);
    const response = await fetch(`${BASE_PATH}/api/email`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) return location.reload();
    setFailed(true);
    setBusy(false);
  }

  const problem = failed && (
    <p role="alert" className="text-sm text-alert">
      That didn&apos;t work. Try again in a moment.
    </p>
  );

  return (
    <>
      <button
        disabled={busy}
        onClick={() => void (guest ? ask() : logOut())}
        className="h-9 shrink-0 rounded-lg border border-line px-3 text-sm font-semibold hover:bg-curb disabled:opacity-60"
      >
        Log out
      </button>
      {!guest && problem}
      <dialog
        ref={dialog}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
        aria-labelledby="log-out-title"
        className="m-auto w-[min(22rem,calc(100svw-2rem))] rounded-xl bg-paper text-ink backdrop:bg-black/60"
      >
        <div className="flex flex-col gap-3 p-5">
          <h2 id="log-out-title" className="text-xl font-bold">
            Leave Stroll?
          </h2>
          <p className="font-normal">
            {accounts === "guest" && friends > 0
              ? `You'll lose your ${friends === 1 ? "friend" : `${friends} friends`}. Create an account to keep them.`
              : "You're a guest, so you can't get this profile back. Next time you'll start fresh with a new nickname."}
          </p>
          {problem}
          {accounts === "guest" && friends > 0 && (
            <Link href="/register" className={`${button} flex flex-none items-center justify-center bg-night text-white hover:bg-night-soft`}>
              Create account
            </Link>
          )}
          <div className="flex gap-2">
            <button onClick={() => dialog.current?.close()} className={`${button} border border-line hover:bg-curb`}>
              Stay
            </button>
            <button disabled={busy} onClick={logOut} className={`${button} ${accounts === "guest" && friends > 0 ? "border border-line hover:bg-curb" : "bg-night text-white hover:bg-night-soft"}`}>
              Leave
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
