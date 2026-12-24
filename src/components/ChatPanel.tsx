"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Bloom } from "./Bloom";
import type { Message, Person } from "@/lib/types";

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const GROUP_MS = 5 * 60_000;
const startsGroup = (message: Message, previous?: Message) =>
  !previous ||
  previous.user_id !== message.user_id ||
  Date.parse(message.created_at) - Date.parse(previous.created_at) > GROUP_MS;

function typingLabel(names: string[]) {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return "Several people are typing…";
}

export function ChatPanel({
  messages,
  me,
  closed,
  empty,
  typing,
  onSend,
  onTyping,
  onPerson,
}: {
  messages: Message[];
  me: string;
  closed: boolean;
  empty: string;
  /** Names of the others who are typing. */
  typing: string[];
  onSend: (body: string) => Promise<string | null>;
  onTyping: (typing: boolean) => void;
  onPerson: (person: Person) => void;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  useEffect(() => {
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages]);

  async function submit() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    atBottom.current = true;
    const problem = await onSend(body).catch(() => "Not sent. Check your connection and try again.");
    setError(problem);
    // Keep anything typed while the message was on its way.
    if (!problem) setDraft((current) => (current === draft ? "" : current));
    setSending(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  }

  return (
    <section aria-label="Chat" className="flex min-h-0 flex-1 flex-col">
      <div
        ref={list}
        role="log"
        tabIndex={0}
        aria-label="Messages"
        onScroll={({ currentTarget: box }) => {
          atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6"
      >
        {messages.length === 0 && <p className="text-mist">{empty}</p>}
        {messages.map((message, index) => (
          <div
            key={message.id}
            className={`flex flex-col ${message.user_id === me ? "items-end" : "items-start"} ${
              startsGroup(message, messages[index - 1]) ? "mt-3.5 first:mt-0" : "mt-1"
            }`}
          >
            {startsGroup(message, messages[index - 1]) && (
              <p className="mb-1 flex max-w-full items-center gap-2 text-sm">
                {message.user_id && message.user_id !== me ? (
                  <button
                    onClick={() => onPerson({ id: message.user_id!, nickname: message.author_name })}
                    className="flex min-w-0 items-center gap-2 font-semibold hover:underline"
                  >
                    <Bloom name={message.author_name} className="size-6" />
                    <span className="truncate">{message.author_name}</span>
                  </button>
                ) : (
                  <span className="flex min-w-0 items-center gap-2 font-semibold">
                    {message.user_id !== me && <Bloom name={message.author_name} className="size-6" />}
                    <span className="truncate">{message.user_id === me ? "You" : message.author_name}</span>
                  </span>
                )}
                <time dateTime={message.created_at} className="shrink-0 text-xs text-mist">
                  {time(message.created_at)}
                </time>
              </p>
            )}
            <p
              dir="auto"
              className={`max-w-[min(85%,65ch)] rounded-2xl px-3.5 py-1.5 break-words whitespace-pre-wrap ${
                message.user_id === me ? "bg-bloom text-soil" : "bg-bed"
              }`}
            >
              {message.body}
            </p>
          </div>
        ))}
      </div>
      {/* Always there, so the messages don't jump when someone starts typing. */}
      {!closed && <p className="h-7 shrink-0 truncate px-4 text-sm text-mist sm:px-6">{typingLabel(typing)}</p>}
      {!closed && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          className="p-3 pt-1 sm:px-6 sm:pb-4"
        >
          {error && (
            <p role="alert" className="mb-2 text-alert">
              {error}
            </p>
          )}
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                onTyping(event.target.value.trim() !== "");
              }}
              onKeyDown={onKeyDown}
              maxLength={2000}
              rows={1}
              dir="auto"
              aria-label="Message"
              placeholder="Write a message"
              className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-3xl border border-edge bg-bed px-4 py-2.5 placeholder:text-mist"
            />
            <button
              disabled={!draft.trim() || sending}
              className="h-11 rounded-full bg-bloom px-5 font-bold text-soil hover:bg-bloom-bright disabled:bg-edge disabled:text-mist"
            >
              Send
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
