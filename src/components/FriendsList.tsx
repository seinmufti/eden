"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useFriends } from "@/lib/useFriends";
import { Face } from "./Faces";
import { FriendChat } from "./FriendChat";
import { FriendRequests } from "./FriendRequests";

const REFRESH_MS = 5_000; // Also how soon a private message shows up.
const MOST_CHATS = 3;

type Chat = { id: string; open: boolean };

/** The friends on the home page: on the right, or below the rooms on a small screen. Guests are asked to register below them. */
export function FriendsList({ guest }: { guest: boolean }) {
  const { friends, problem, act } = useFriends(true, { refreshMs: REFRESH_MS });
  const [chats, setChats] = useState<Chat[]>([]); // The newest first.
  // The newest message of each friend that was seen here, or closed. What the list says can be a few seconds old.
  const [seen, setSeen] = useState<ReadonlyMap<string, number>>(new Map());
  const [removing, setRemoving] = useState<string | null>(null);

  const count = friends?.friends.length ?? 0;
  const isNew = ({ id, unread }: { id: string; unread: number | null }) => unread !== null && unread > (seen.get(id) ?? 0);

  const read = useCallback(
    (id: string, message: number) => setSeen((current) => ((current.get(id) ?? 0) >= message ? current : new Map(current).set(id, message))),
    [],
  );
  const openChat = (id: string) => setChats((current) => [{ id, open: true }, ...current.filter((chat) => chat.id !== id)].slice(0, MOST_CHATS));

  // A new message opens its chat by itself, where there is room for one beside the page.
  const [checked, setChecked] = useState(friends);
  if (checked !== friends) {
    setChecked(friends);
    const waiting = friends?.friends.filter((friend) => isNew(friend) && !chats.some(({ id }) => id === friend.id)) ?? [];
    const space = matchMedia("(min-width: 40rem)").matches ? MOST_CHATS - chats.length : 0;
    if (waiting.length && space > 0) setChats([...chats, ...waiting.slice(0, space).map(({ id }) => ({ id, open: true }))]);
  }

  const register = guest && (
    <Link href="/register" className="flex items-center justify-between gap-4 rounded-xl bg-night px-4 py-3 text-sm font-semibold text-white hover:bg-night-soft">
      {count === 0 ? "You're a guest. Create an account" : `Create an account to keep your ${count === 1 ? "friend" : `${count} friends`}`}
      <span aria-hidden="true">→</span>
    </Link>
  );
  return (
    <>
      <section aria-label="Friends" className="flex flex-col gap-3 rounded-2xl bg-paper p-4 sm:p-5 lg:sticky lg:top-5 lg:max-h-[calc(100svh-2.5rem)] lg:w-64 lg:shrink-0 lg:overflow-y-auto xl:w-72">
        <h2 className="text-xl font-bold">Friends</h2>
        <FriendRequests
          requests={friends?.requests ?? []}
          onAnswer={({ id }, accept) => void act(accept ? "accept_friend" : "remove_friend", { user: id })}
        />
        {friends && count === 0 && friends.requests.length === 0 && <p className="text-muted">No friends yet.</p>}
        <ul className="grid grid-cols-1 gap-x-8 gap-y-1 empty:hidden sm:grid-cols-2 lg:grid-cols-1">
          {friends?.friends.map((friend) => (
            <li key={friend.id} className="relative -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-curb/60">
              <Face name={friend.nickname} className={`size-9 ${friend.online ? "" : "opacity-40"}`} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-semibold">
                  {/* Covers the whole row, below its other link and button. */}
                  <button onClick={() => openChat(friend.id)} className="min-w-0 truncate after:absolute after:inset-0 after:rounded-xl">
                    <span className="sr-only">Message </span>
                    {friend.nickname}
                  </button>
                  {isNew(friend) && (
                    <span className="shrink-0 rounded-full bg-like px-2 text-xs text-white">New</span>
                  )}
                  {friend.guest && !isNew(friend) && <span className="shrink-0 rounded-md bg-curb px-1.5 text-xs text-muted">Guest</span>}
                </p>
                <p className="truncate text-sm text-muted">
                  {friend.room ? (
                    <>
                      In{" "}
                      <Link href={`/room/${friend.room.id}`} className="relative text-night underline">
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
              className={`relative h-10 shrink-0 rounded-lg px-3 text-sm lg:px-2 hover:bg-curb ${removing === friend.id ? "text-alert" : "text-muted"}`}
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
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-row-reverse items-end gap-3 sm:px-4 max-sm:[&>:not(:first-child)]:hidden max-lg:[&>:nth-child(n+3)]:hidden">
      {chats.map((chat) => {
        const friend = friends?.friends.find(({ id }) => id === chat.id);
        return (
          friend && (
            <FriendChat
              key={chat.id}
              friend={friend}
              open={chat.open}
              onToggle={() => setChats((current) => current.map((other) => (other.id === chat.id ? { ...other, open: !other.open } : other)))}
              onClose={() => {
                if (friend.unread) read(chat.id, friend.unread);
                setChats((current) => current.filter(({ id }) => id !== chat.id));
              }}
              onRead={read}
            />
          )
        );
      })}
    </div>
    </>
  );
}
