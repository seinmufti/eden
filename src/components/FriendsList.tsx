"use client";

import Link from "next/link";
import { useState } from "react";
import { useFriends } from "@/lib/useFriends";
import { Face } from "./Faces";
import { FriendRequests } from "./FriendRequests";

/** The friends on the home page: on the right, or below the rooms on a small screen. Guests are asked to register below them. */
export function FriendsList({ guest }: { guest: boolean }) {
  const { friends, problem, act } = useFriends();
  const [removing, setRemoving] = useState<string | null>(null);

  const count = friends?.friends.length ?? 0;
  const register = guest && (
    <Link href="/register" className="flex items-center justify-between gap-4 rounded-xl bg-night px-4 py-3 text-sm font-semibold text-white hover:bg-night-soft">
      {count === 0 ? "You're a guest. Create an account" : `Create an account to keep your ${count === 1 ? "friend" : `${count} friends`}`}
      <span aria-hidden="true">→</span>
    </Link>
  );
  return (
    <section aria-label="Friends" className="flex flex-col gap-3 rounded-2xl bg-paper p-4 sm:p-5 lg:sticky lg:top-5 lg:max-h-[calc(100svh-2.5rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto xl:w-72">
      <h2 className="text-xl font-bold">Friends</h2>
      <FriendRequests
        requests={friends?.requests ?? []}
        onAnswer={({ id }, accept) => void act(accept ? "accept_friend" : "remove_friend", { user: id })}
      />
      {friends && count === 0 && friends.requests.length === 0 && <p className="text-muted">No friends yet.</p>}
      <ul className="grid gap-x-8 gap-y-1 empty:hidden sm:grid-cols-2 lg:grid-cols-1">
        {friends?.friends.map((friend) => (
          <li key={friend.id} className="flex items-center gap-3 py-1.5">
            <Face name={friend.nickname} className={`size-9 ${friend.online ? "" : "opacity-40"}`} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-semibold">
                <span className="truncate">{friend.nickname}</span>
                {friend.guest && <span className="shrink-0 rounded-md bg-curb px-1.5 text-xs text-muted">Guest</span>}
              </p>
              <p className="truncate text-sm text-muted">
                {friend.room ? (
                  <>
                    In{" "}
                    <Link href={`/room/${friend.room.id}`} className="text-night underline">
                      {friend.room.name}
                    </Link>
                  </>
                ) : friend.online ? (
                  "Online"
                ) : (
                  "Offline"
                )}
              </p>
            </div>
            <button
              onClick={() => {
                if (removing !== friend.id) return setRemoving(friend.id);
                setRemoving(null);
                void act("remove_friend", { user: friend.id });
              }}
              onBlur={() => setRemoving(null)}
              aria-label={removing === friend.id ? `Really remove ${friend.nickname}` : `Remove ${friend.nickname}`}
              className={`h-10 shrink-0 rounded-lg px-3 text-sm lg:px-2 hover:bg-curb ${removing === friend.id ? "text-alert" : "text-muted"}`}
            >
              {removing === friend.id ? "Really remove?" : "Remove"}
            </button>
          </li>
        ))}
      </ul>
      {problem && (
        <p role="alert" className="text-alert">
          {problem}
        </p>
      )}
      {register}
    </section>
  );
}
