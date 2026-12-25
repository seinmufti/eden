"use client";

import { useRef, useState, type ReactNode } from "react";
import type { Like, Message } from "@/lib/types";
import { ChatPanel } from "./ChatPanel";
import { Face } from "./Faces";
import { MicIcon } from "./icons";

const NAME = "Quiet dude";
const NO_LIKES: ReadonlyMap<number, Like> = new Map();
const nothing = () => {};

/** A bot who keeps someone company until a real person turns up. He never says a word,
 * and lives only on this screen: nothing written to him is sent anywhere. */
export function QuietDude({ me, voice, actions }: { me: string; voice: boolean; actions: ReactNode }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const lastId = useRef(0);

  async function keep(body: string) {
    const id = ++lastId.current;
    setMessages((current) => [...current, { id, user_id: me, author_name: "You", body, created_at: new Date().toISOString() }]);
    return null;
  }

  return (
    <main className="flex h-svh w-full flex-col">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-curb bg-paper px-4 py-2.5 sm:px-6 sm:py-3">
        <h1 className="flex min-w-0 flex-1 basis-full items-center gap-2.5 text-lg font-bold sm:basis-0">
          <Face name={NAME} className="size-8 animate-pop" />
          <span className="truncate">{NAME}</span>
          <span className="rounded-md bg-curb px-2 py-0.5 text-xs font-semibold text-muted">bot</span>
        </h1>
        {actions}
      </header>
      <div className="flex min-h-0 flex-1 flex-col sm:flex-row-reverse">
        {voice && (
          <aside className="flex shrink-0 items-center gap-3 border-curb bg-paper px-4 py-3 max-sm:border-b sm:w-60 sm:flex-col sm:justify-center sm:border-l sm:p-5 lg:w-80">
            <Face name={NAME} className="size-12 sm:size-24" />
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <MicIcon off className="size-4" /> Muted
            </p>
          </aside>
        )}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <ChatPanel
            messages={messages}
            likes={NO_LIKES}
            me={me}
            closed={false}
            empty="You're both here. Say hello."
            typing={[]}
            onSend={keep}
            onLike={nothing}
            onTyping={nothing}
            onPerson={nothing}
          />
        </div>
      </div>
    </main>
  );
}
