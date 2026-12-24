"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { call } from "@/lib/call";
import type { Person } from "@/lib/types";
import { useFriends } from "@/lib/useFriends";
import { useRoom } from "@/lib/useRoom";
import { Bloom, RoomFlower, roomColor } from "./Bloom";
import { ChatPanel } from "./ChatPanel";
import { FriendRequests } from "./FriendRequests";
import { PersonDialog } from "./PersonDialog";
import { VoicePanel } from "./VoicePanel";

/** Whether we have an account, or "off" when this Eden doesn't offer them. */
export type Accounts = "member" | "guest" | "off";

/** One conversation: a topic room or a match. */
export function RoomView({
  roomId,
  kind,
  me,
  voice,
  accounts,
  title,
  limit = 0,
  start,
  actions,
  whenEnded,
}: {
  roomId: string;
  kind: "public" | "match";
  me: string;
  voice: boolean;
  accounts: Accounts;
  /** Left out for a match, which is titled with the other person's name. */
  title?: string;
  /** How many people a topic room holds. */
  limit?: number;
  start?: ReactNode;
  actions?: ReactNode;
  whenEnded?: ReactNode;
}) {
  const { messages, members, connected, ended, problem, send, setTyping } = useRoom(roomId, kind);
  const { friends, act } = useFriends(accounts !== "off");
  const [person, setPerson] = useState<Person | null>(null);
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    let stopped = false;
    void call<Person[]>("my_blocks").then(({ data }) => {
      if (!stopped && data) setBlocked(new Set(data.map(({ id }) => id)));
    });
    return () => {
      stopped = true;
    };
  }, []);

  const visible = useMemo(
    () => messages.filter((message) => !message.user_id || !blocked.has(message.user_id)),
    [messages, blocked],
  );
  const others = members.filter(({ id }) => id !== me);
  const partner = kind === "match" ? others[0] : undefined;

  function friendship(id: string) {
    if (accounts === "off") return null;
    if (accounts === "guest") return "guest";
    if (friends?.friends.some((friend) => friend.id === id)) return "friends";
    if (friends?.requests.some((request) => request.id === id)) return "asked";
    return friends?.sent.includes(id) ? "sent" : "none";
  }

  function changeBlocked(id: string, nowBlocked: boolean) {
    setBlocked((current) => {
      const next = new Set(current);
      if (nowBlocked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <main className="mx-auto flex h-svh w-full max-w-6xl flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
        {start}
        {title && (
          <span style={{ background: roomColor(title) }} className="rounded-xl p-1 text-soil">
            <RoomFlower people={members.length} limit={limit} className="size-7" />
          </span>
        )}
        <div className={kind === "match" ? "min-w-0 flex-1 basis-full sm:basis-0" : "min-w-0 flex-1"}>
          <h1 className="flex items-center gap-2.5 font-display text-lg font-bold">
            {partner && <Bloom key={partner.id} name={partner.nickname} className="size-8 animate-pop" />}
            <span className="truncate">{title ?? partner?.nickname ?? "Someone new"}</span>
          </h1>
        </div>
        {partner && (
          <button onClick={() => setPerson(partner)} className="h-10 rounded-full border border-edge px-4 text-sm font-semibold hover:bg-edge">
            {accounts === "member" ? "Add, block or report" : "Block or report"}
          </button>
        )}
        {actions}
      </header>
      {friends && friends.requests.length > 0 && (
        <div className="max-h-40 shrink-0 overflow-y-auto px-3 pb-3 sm:px-6">
          <FriendRequests
            requests={friends.requests}
            onAnswer={({ id }, accept) => void act(accept ? "accept_friend" : "remove_friend", { user: id })}
          />
        </div>
      )}

      {problem ? (
        <p role="alert" className="p-6 text-lg text-alert">
          {problem}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row-reverse">
          {(kind === "public" || (voice && !ended)) && (
            <aside className="flex max-h-[40%] shrink-0 flex-col gap-3 overflow-y-auto rounded-2xl bg-bed p-3 mx-3 sm:mt-2 sm:mr-6 sm:ml-0 sm:mb-5 sm:max-h-none sm:w-56 lg:w-64">
              {voice && !ended && (
                <VoicePanel roomId={roomId} me={me} direct={kind === "match"} ready={connected} hidden={blocked} onPerson={setPerson} />
              )}
              {kind === "public" && (
                <section aria-label="People here">
                  <h2 className="text-sm font-semibold">{members.length === 1 ? "Just you here" : `${members.length} here`}</h2>
                  <ul className="mt-1 flex flex-wrap gap-x-1 sm:flex-col">
                    {others.map((other) => (
                      <li key={other.id} className="min-w-0">
                        <button
                          onClick={() => setPerson(other)}
                          className="flex max-w-full items-center gap-2 rounded-full py-1 pr-3 pl-1 text-sm text-left hover:bg-edge"
                        >
                          <Bloom name={other.nickname} className="size-6" />
                          <span className="truncate">{other.nickname}</span>
                          {blocked.has(other.id) && <span className="text-mist"> (blocked)</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          )}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {!connected && !ended && (
              <p role="status" className="px-4 pt-3 text-mist sm:px-6">
                Connecting…
              </p>
            )}
            <ChatPanel
              messages={visible}
              me={me}
              closed={ended}
              empty={kind === "match" ? "You're both here. Say hello." : "It's quiet. Say something to start."}
              typing={others.filter(({ id, typing }) => typing && !blocked.has(id)).map(({ nickname }) => nickname)}
              onSend={send}
              onTyping={setTyping}
              onPerson={setPerson}
            />
            {ended && (
              <div role="status" className="flex flex-wrap items-center gap-4 p-4 sm:px-6">
                <p className="flex-1">This conversation has ended.</p>
                {whenEnded}
              </div>
            )}
          </div>
        </div>
      )}

      {person && (
        <PersonDialog
          key={person.id}
          person={person}
          roomId={roomId}
          blocked={blocked.has(person.id)}
          friendship={friendship(person.id)}
          onFriend={() => act("add_friend", { user: person.id, room: roomId })}
          onBlockedChange={(nowBlocked) => changeBlocked(person.id, nowBlocked)}
          onClose={() => setPerson(null)}
        />
      )}
    </main>
  );
}
