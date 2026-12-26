"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { call } from "@/lib/call";
import { explain } from "@/lib/errors";
import type { DirectMessage, Friend } from "@/lib/types";
import { Face } from "./Faces";

const SYNC_MS = 2_000;
const LONGEST = 2000;

const merge = (current: DirectMessage[], more: DirectMessage[]) =>
  more.length === 0 ? current : [...new Map([...current, ...more].map((message) => [message.id, message])).values()].sort((a, b) => a.id - b.id);

/** One small chat at the bottom of the page. The bar on top folds it away. */
export function FriendChat({
  friend,
  open,
  onToggle,
  onClose,
  onRead,
}: {
  friend: Friend;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  /** Called with the newest message on screen. */
  onRead: (id: string, message: number) => void;
}) {
  const { id, nickname, online } = friend;
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const after = useRef<number | null>(null); // Only moved by syncs, as something of theirs may sit just before ours.

  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function sync() {
      if (!document.hidden) {
        const { data, error } = await call<DirectMessage[]>("direct_sync", { user: id, after: after.current }, 10_000);
        if (stopped) return;
        if (data) {
          const newest = data.at(-1)?.id;
          if (newest) {
            after.current = newest;
            onRead(id, newest);
          }
          setMessages((current) => merge(current ?? [], data));
        } else if (error === "not_friends") return setProblem(explain(error));
      }
      timer = setTimeout(sync, SYNC_MS);
    }
    void sync();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [open, id, onRead]);

  useEffect(() => {
    if (open && atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, open]);

  async function submit() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setProblem(null);
    const { data, error } = await call<DirectMessage>("send_direct", { user: id, body }, 10_000);
    setSending(false);
    if (error !== null) return setProblem(explain(error));
    atBottom.current = true;
    // Whatever was typed while it was being sent stays.
    setDraft((current) => (current.trim() === body ? "" : current));
    setMessages((current) => merge(current ?? [], [data]));
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") return onClose();
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  }

  return (
    <section
      aria-label={`Chat with ${nickname}`}
      className="pointer-events-auto flex w-72 min-w-0 flex-col overflow-hidden rounded-t-xl border border-b-0 border-line bg-paper shadow-lg max-sm:w-full"
    >
      <div className="flex shrink-0 items-center bg-night text-white">
        <button aria-expanded={open} onClick={onToggle} className="flex h-11 min-w-0 flex-1 items-center gap-2 pl-3 text-left font-semibold">
          <Face name={nickname} className="size-7 shrink-0" />
          <span className="truncate">{nickname}</span>
          <span className={`size-2 shrink-0 rounded-full ${online ? "bg-mint" : "bg-white/30"}`}>
            <span className="sr-only">{online ? "Online" : "Offline"}</span>
          </span>
        </button>
        <button aria-label={`Close chat with ${nickname}`} onClick={onClose} className="size-11 shrink-0 text-xl leading-none hover:bg-white/15">
          ×
        </button>
      </div>
      {open && (
        <>
          <div
            ref={list}
            role="log"
            tabIndex={0}
            aria-label={`Messages with ${nickname}`}
            onScroll={({ currentTarget: box }) => {
              atBottom.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
            }}
            className="flex h-[min(18rem,45svh)] flex-col gap-1 overflow-y-auto bg-pavement p-3 text-sm"
          >
            {messages?.length === 0 && <p className="text-muted">Say hello.</p>}
            {messages?.map((message) => (
              <p
                key={message.id}
                dir="auto"
                title={new Date(message.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                className={`max-w-[85%] shrink-0 rounded-xl px-3 py-1.5 break-words whitespace-pre-wrap ${message.mine ? "self-end bg-mint" : "self-start bg-paper"}`}
              >
                {message.body}
              </p>
            ))}
          </div>
          {problem && (
            <p role="alert" className="px-3 pt-2 text-sm text-alert">
              {problem}
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
            className="flex items-end gap-2 p-2"
          >
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              maxLength={LONGEST}
              rows={1}
              dir="auto"
              aria-label={`Message ${nickname}`}
              placeholder="Write a message"
              className="field-sizing-content max-h-24 min-h-10 min-w-0 flex-1 resize-none rounded-lg border border-line px-3 py-2 text-base placeholder:text-muted sm:text-sm"
            />
            <button disabled={!draft.trim() || sending} className="h-10 rounded-lg bg-night px-3 text-sm font-bold text-white hover:bg-night-soft disabled:bg-curb disabled:text-muted">
              Send
            </button>
          </form>
        </>
      )}
    </section>
  );
}
