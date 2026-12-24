"use client";

import Link from "next/link";
import { useState } from "react";
import { useFriends } from "@/lib/useFriends";
import { Bloom } from "./Bloom";
import { FriendRequests } from "./FriendRequests";

/** The friends section of the home page, for people with an account. */
export function FriendsList() {
  const { friends, problem, act } = useFriends();
  const [removing, setRemoving] = useState<string | null>(null);

  return (
    <section aria-label="Friends" className="flex flex-col gap-3">
      <h2 className="font-display text-xl font-bold">Friends</h2>
      <FriendRequests
        requests={friends?.requests ?? []}
        onAnswer={({ id }, accept) => void act(accept ? "accept_friend" : "remove_friend", { user: id })}
      />
      {friends?.friends.length === 0 && (
        <p className="text-mist">Nobody yet. In a room or match, press someone&apos;s name to add them.</p>
      )}
      <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {friends?.friends.map((friend) => (
          <li key={friend.id} className="flex items-center gap-3 py-1.5">
            <Bloom name={friend.nickname} className={`size-9 ${friend.online ? "" : "opacity-40"}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{friend.nickname}</p>
              <p className="truncate text-sm text-mist">
                {friend.room ? (
                  <>
                    In{" "}
                    <Link href={`/room/${friend.room.id}`} className="text-bloom underline">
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
              className={`h-10 shrink-0 rounded-full px-3 text-sm hover:bg-edge ${removing === friend.id ? "text-alert" : "text-mist"}`}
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
    </section>
  );
}
