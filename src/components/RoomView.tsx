"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { call } from "@/lib/call";
import type { Person } from "@/lib/types";
import { useFriends } from "@/lib/useFriends";
import { useRoom } from "@/lib/useRoom";
import { useTabNotice } from "@/lib/useTabNotice";
import { Face, roomColor } from "./Faces";
import { ChatPanel, type ChatHandle } from "./ChatPanel";
import { FriendRequests } from "./FriendRequests";
import { KickVote } from "./KickVote";
import { PersonDialog } from "./PersonDialog";
import { SaveFriends } from "./SaveFriends";
import { VoicePanel } from "./VoicePanel";

/** Whether we have an account, or "off" when this Stroll doesn't offer them. */
export type Accounts = "member" | "guest" | "off";

/** One conversation: a topic room or a match. */
export function RoomView({
  roomId,
  kind,
  me,
  voice,
  accounts,
  title,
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
  start?: ReactNode;
  actions?: ReactNode;
  whenEnded?: ReactNode;
}) {
  const { messages, unsent, likes, like, members, vote, connected, ended, problem, send, resend, discard, setTyping } = useRoom(roomId, kind, me);
  const relations = members.map(({ id, friendship }) => `${id}:${friendship}`).join();
  const { friends, act } = useFriends(accounts !== "off", { news: relations });
  const [friendsBefore, setFriendsBefore] = useState<ReadonlySet<string> | null>(null);
  if (friends && !friendsBefore) setFriendsBefore(new Set(friends.friends.map(({ id }) => id)));
  const [person, setPerson] = useState<Person | null>(null);
  const chat = useRef<ChatHandle>(null);
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(new Set());
  const [knowsBlocked, setKnowsBlocked] = useState(false);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      const { data } = await call<Person[]>("my_blocks");
      if (stopped) return;
      if (!data) {
        timer = setTimeout(load, 3_000);
        return;
      }
      setBlocked(new Set(data.map(({ id }) => id)));
      setKnowsBlocked(true);
    }
    void load();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const visible = useMemo(
    () =>
      messages
        .filter((message) => !message.user_id || !blocked.has(message.user_id))
        .map((message) => (message.reply?.user_id && blocked.has(message.reply.user_id) ? { ...message, reply: null } : message)),
    [messages, blocked],
  );
  useTabNotice(visible, me, kind === "match", connected);
  const others = members.filter(({ id }) => id !== me);
  // The public voice room is only for talking, and the public chat only for typing.
  const stage = kind === "public" && voice;
  const partner = kind === "match" ? others[0] : undefined;

  // In a match there is nobody else it could be for.
  const mentionable = kind === "public" && !stage && !ended ? others.filter(({ id }) => !blocked.has(id)) : [];

  const answer = ({ id }: Person, accept: boolean) => void act(accept ? "accept_friend" : "remove_friend", { user: id });

  function friendship(id: string) {
    if (accounts === "off") return null;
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
    <main className="flex h-svh w-full flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-curb bg-paper px-4 py-2.5 sm:px-6 sm:py-3">
        {start}
        <div className={kind === "match" ? "min-w-0 flex-1 basis-full sm:basis-0" : "min-w-0 flex-1"}>
          <h1 className="flex items-center gap-2.5 text-lg font-bold">
            {partner && <Face key={partner.id} name={partner.nickname} className="size-8 animate-pop" />}
            {title ? (
              <span style={{ background: roomColor(title) }} className="min-w-0 truncate rounded-lg px-4 pt-2 pb-1 text-white">
                {title}
              </span>
            ) : (
              <span className="truncate">{partner?.nickname ?? "Someone new"}</span>
            )}
          </h1>
        </div>
        {partner && (
          <button onClick={() => setPerson(partner)} className="h-10 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-curb">
            {accounts !== "off" ? "Add, block or report" : "Block or report"}
          </button>
        )}
        {actions}
      </header>

      {/* Never in the middle of a call. The home page asks too. */}
      {friends?.guest && friends.friends.length > 0 && (!voice || ended) && <SaveFriends friends={friends.friends} />}

      {vote && !problem && <KickVote key={vote.id} vote={vote} roomId={roomId} />}

      {problem ? (
        <p role="alert" className="p-6 text-lg text-alert">
          {problem}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row-reverse">
          {stage && (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-night">
              {/* The chat shows these, but there is none here. */}
              {friends && friends.requests.length > 0 && (
                <div className="max-h-40 shrink-0 overflow-y-auto bg-pavement p-3">
                  <FriendRequests requests={friends.requests} onAnswer={answer} />
                </div>
              )}
              <VoicePanel roomId={roomId} me={me} direct={false} ready={connected && knowsBlocked} hidden={blocked} people={members} onPerson={setPerson} />
            </div>
          )}
          {!stage && (kind === "public" || (voice && !ended)) && (
            <aside className="flex max-h-[40%] shrink-0 flex-col gap-3 overflow-y-auto border-curb bg-paper px-4 py-3 max-sm:border-b sm:max-h-none sm:w-60 sm:border-l sm:p-5 lg:w-80">
              {voice && !ended && (
                <VoicePanel roomId={roomId} me={me} direct ready={connected} hidden={blocked} onPerson={setPerson} />
              )}
              {kind === "public" && (
                <section aria-label="People here">
                  <h2 className="text-sm font-semibold">{members.length === 1 ? "Just you here" : `${members.length} here`}</h2>
                  <ul className="mt-1 flex flex-wrap gap-x-1 sm:flex-col">
                    {others.map((other) => (
                      <li key={other.id} className="min-w-0">
                        <button
                          onClick={() => setPerson(other)}
                          className="flex max-w-full items-center gap-2 rounded-lg py-1 pr-3 pl-1 text-sm text-left hover:bg-curb"
                        >
                          <Face name={other.nickname} className="size-6" />
                          <span className="truncate">{other.nickname}</span>
                          {blocked.has(other.id) && <span className="text-muted"> (blocked)</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          )}
          {!stage && (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              {!connected && !ended && (
                <p role="status" className="mx-auto w-full max-w-4xl px-4 pt-3 text-muted sm:px-6">
                  Connecting…
                </p>
              )}
              <ChatPanel
                ref={chat}
                people={mentionable}
                messages={visible}
                unsent={unsent}
                likes={likes}
                onLike={like}
                me={me}
                closed={ended}
                empty={kind === "match" ? "You're both here. Say hello." : "It's quiet. Say something to start."}
                typing={others.filter(({ id, typing }) => typing && !blocked.has(id)).map(({ nickname }) => nickname)}
                onSend={send}
                onResend={resend}
                onDiscard={discard}
                onTyping={setTyping}
                onPerson={setPerson}
                requests={friends?.requests}
                onAnswer={answer}
                newFriends={friends?.friends.filter(({ id }) => friendsBefore && !friendsBefore.has(id))}
                guest={connected && !ended && (friends?.guest ?? accounts === "guest")}
              />
              {ended && (
                <div role="status" className="mx-auto flex w-full max-w-4xl flex-wrap items-center gap-4 p-4 sm:px-6">
                  <p className="flex-1">This conversation has ended.</p>
                  {whenEnded}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {person && (
        <PersonDialog
          key={person.id}
          person={person}
          roomId={roomId}
          blocked={blocked.has(person.id)}
          friendship={friendship(person.id)}
          canKick={kind === "public" && members.some(({ id }) => id === person.id)}
          onFriend={() => act("add_friend", { user: person.id, room: roomId })}
          onMention={mentionable.some(({ id }) => id === person.id) ? () => chat.current?.mention(person) : undefined}
          onBlockedChange={(nowBlocked) => changeBlocked(person.id, nowBlocked)}
          onClose={() => setPerson(null)}
        />
      )}
    </main>
  );
}
