"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { call } from "@/lib/call";
import type { Person } from "@/lib/types";
import { useRoom } from "@/lib/useRoom";
import { ChatPanel } from "./ChatPanel";
import { PersonDialog } from "./PersonDialog";
import { VoicePanel } from "./VoicePanel";

/** One conversation: a topic room or a match. */
export function RoomView({
  roomId,
  kind,
  me,
  voice,
  title,
  start,
  actions,
  whenEnded,
}: {
  roomId: string;
  kind: "public" | "match";
  me: string;
  voice: boolean;
  /** Left out for a match, which is titled with the other person's name. */
  title?: string;
  start?: ReactNode;
  actions?: ReactNode;
  whenEnded?: ReactNode;
}) {
  const { messages, members, connected, ended, problem, send, setTyping } = useRoom(roomId, kind);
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

  function changeBlocked(id: string, nowBlocked: boolean) {
    setBlocked((current) => {
      const next = new Set(current);
      if (nowBlocked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <main className="mx-auto flex h-dvh w-full max-w-6xl flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-edge px-4 py-3 sm:px-6">
        {start}
        <div className={kind === "match" ? "min-w-0 flex-1 basis-full sm:basis-0" : "min-w-0 flex-1"}>
          <h1 className="truncate font-display text-xl font-semibold">
            {title ?? partner?.nickname ?? "Someone new"}
          </h1>
        </div>
        {partner && (
          <button onClick={() => setPerson(partner)} className="h-11 rounded-lg border border-edge px-4 font-semibold hover:bg-edge">
            Block or report
          </button>
        )}
        {actions}
      </header>

      {problem ? (
        <p role="alert" className="p-6 text-bloom">
          {problem}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row-reverse">
          {(kind === "public" || (voice && !ended)) && (
            <aside className="flex max-h-[40%] shrink-0 flex-col gap-4 overflow-y-auto border-b border-edge p-4 lg:max-h-none lg:w-72 lg:border-b-0 lg:border-l">
              {voice && !ended && (
                <VoicePanel roomId={roomId} me={me} direct={kind === "match"} ready={connected} hidden={blocked} onPerson={setPerson} />
              )}
              {kind === "public" && (
                <section aria-label="People here">
                  <h2 className="font-semibold">{members.length === 1 ? "Just you here" : `${members.length} here`}</h2>
                  <ul className="mt-1 flex flex-wrap gap-x-1 lg:flex-col">
                    {others.map((other) => (
                      <li key={other.id} className="min-w-0">
                        <button
                          onClick={() => setPerson(other)}
                          className="max-w-full truncate rounded-lg px-2 py-1.5 text-left hover:bg-edge"
                        >
                          {other.nickname}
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
              <div role="status" className="flex flex-wrap items-center gap-4 border-t border-edge p-4 sm:px-6">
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
          onBlockedChange={(nowBlocked) => changeBlocked(person.id, nowBlocked)}
          onClose={() => setPerson(null)}
        />
      )}
    </main>
  );
}
