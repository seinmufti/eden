"use client";

import Link from "next/link";
import { useState } from "react";
import type { Person } from "@/lib/types";

const KEY = "stroll:asked-to-save-friends";

// Storage can be turned off in the browser. Then it just asks again.
function wasAsked() {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Asks a guest with friends to register, until they say no once. */
export function SaveFriends({ friends }: { friends: Person[] }) {
  const [closed, setClosed] = useState(wasAsked);
  if (closed) return null;

  function close() {
    setClosed(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  }

  return (
    <div role="status" className="mx-3 mt-3 flex shrink-0 flex-wrap items-center gap-3 rounded-xl bg-night px-3 py-2 text-sm text-white sm:mx-6">
      <p className="min-w-0 flex-1 basis-48 break-words">
        {friends.length === 1 ? (
          <>
            You and <strong>{friends[0].nickname}</strong> are friends. Create an account so you don&apos;t lose them.
          </>
        ) : (
          <>Create an account so you don&apos;t lose your {friends.length} friends.</>
        )}
      </p>
      <div className="flex gap-2">
        {/* In a new tab, because leaving the page would end the conversation. */}
        <Link href="/register" target="_blank" className="flex h-9 items-center rounded-lg bg-white px-4 font-semibold text-ink">
          Create account
        </Link>
        <button onClick={close} className="h-9 rounded-lg px-3 font-semibold hover:bg-white/15">
          Not now
        </button>
      </div>
    </div>
  );
}
