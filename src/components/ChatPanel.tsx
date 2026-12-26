"use client";

import Link from "next/link";
import { Fragment, useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { EMOJIS, onlyEmojis } from "@/lib/emojis";
import { Face } from "./Faces";
import { FriendRequests } from "./FriendRequests";
import { HeartIcon, SmileIcon } from "./icons";
import type { Like, Message, Person, Unsent } from "@/lib/types";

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

const LONGEST = 2000;
const DOUBLE_MS = 350;
const TIP_EVERY_MS = 10 * 60_000;
const NONE_UNSENT: Unsent[] = [];
const NOBODY: Person[] = [];
const nothing = () => {};

function GuestTip() {
  return (
    <p className="mt-3.5 text-center text-sm text-balance text-muted first:mt-0">
      You can add friends as a guest. To keep them if you log out or clear your cookies,{" "}
      {/* In a new tab, because leaving the page would end the conversation. */}
      <Link href="/register" target="_blank" className="underline">
        create an account
      </Link>
      .
    </p>
  );
}

export function ChatPanel({
  messages,
  unsent = NONE_UNSENT,
  likes,
  me,
  closed,
  empty,
  typing,
  onSend,
  onResend,
  onDiscard,
  onLike,
  onTyping,
  onPerson,
  requests = NOBODY,
  onAnswer = nothing,
  newFriends = NOBODY,
  guest = false,
}: {
  messages: Message[];
  unsent?: Unsent[];
  likes: ReadonlyMap<number, Like>;
  me: string;
  closed: boolean;
  empty: string;
  /** Names of the others who are typing. */
  typing: string[];
  onSend: (body: string) => void;
  onResend?: (message: Unsent) => void;
  onDiscard?: (message: Unsent) => void;
  onLike: (message: number, liked: boolean) => void;
  onTyping: (typing: boolean) => void;
  onPerson: (person: Person) => void;
  /** Friend requests waiting for an answer. */
  requests?: Person[];
  onAnswer?: (person: Person, accept: boolean) => void;
  /** People who became friends during this chat. */
  newFriends?: Person[];
  /** Shows the tip about accounts. Turn it on once the messages have loaded. */
  guest?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [picking, setPicking] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  // The message the tip is under, or 0 for the top. It moves down to the newest one now and then.
  const [tipUnder, setTipUnder] = useState<number | null>(null);
  const newest = messages.at(-1)?.id ?? 0;
  if (guest && tipUnder === null) setTipUnder(newest);
  const moveTip = useEffectEvent(() => setTipUnder(newest));
  useEffect(() => {
    if (!guest) return;
    const timer = setInterval(() => moveTip(), TIP_EVERY_MS);
    return () => clearInterval(timer);
  }, [guest]);
  const lastTap = useRef({ id: 0, at: 0 });
  const caret = useRef([0, 0]); // Where the next emoji goes.

  useEffect(() => {
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, unsent, picking, requests.length, newFriends.length, guest, tipUnder]);

  function submit() {
    const body = draft.trim();
    if (!body) return;
    // Ready for the next message, also after pressing Send. With the emojis open on a phone, the keyboard stays away.
    if (!picking || !matchMedia("(pointer: coarse)").matches) box.current?.focus();
    atBottom.current = true;
    setDraft("");
    onSend(body);
  }

  /** Two quick taps or clicks on a message. Not every phone reports those as a double click. */
  function tap(id: number, at: number) {
    const twice = lastTap.current.id === id && at - lastTap.current.at < DOUBLE_MS;
    lastTap.current = twice ? { id: 0, at: 0 } : { id, at };
    if (twice && !likes.get(id)?.mine) onLike(id, true);
  }

  function write(text: string) {
    setDraft(text);
    onTyping(text.trim() !== "");
  }

  function addEmoji(emoji: string) {
    const [start, end] = caret.current.map((at) => Math.min(at, draft.length));
    const text = draft.slice(0, start) + emoji + draft.slice(end);
    if (text.length > LONGEST) return;
    const after = start + emoji.length;
    caret.current = [after, after];
    write(text);
    // Only while typing, because some phones open the keyboard for this.
    requestAnimationFrame(() => {
      if (document.activeElement === box.current) box.current?.setSelectionRange(after, after);
    });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  const shown: (Message & { problem?: string | null })[] = [...messages, ...unsent];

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
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-6 sm:py-6">
          {shown.length === 0 && <p className="text-muted">{empty}</p>}
          {guest && tipUnder === 0 && <GuestTip />}
          {shown.map((message, index) => {
            const like = likes.get(message.id);
            const canLike = !closed && message.user_id !== me;
            return (
              <Fragment key={message.id}>
                <div
                  className={`flex flex-col ${message.user_id === me ? "items-end" : "items-start"} ${
                    startsGroup(message, shown[index - 1]) ? "mt-3.5 first:mt-0" : "mt-1"
                  }`}
                >
                  {startsGroup(message, shown[index - 1]) && (
                    <p className="mb-1 flex max-w-full items-center gap-2 text-sm">
                      {message.user_id && message.user_id !== me ? (
                        <button
                          onClick={() => onPerson({ id: message.user_id!, nickname: message.author_name })}
                          className="flex min-w-0 items-center gap-2 font-semibold hover:underline"
                        >
                          <Face name={message.author_name} className="size-6" />
                          <span className="truncate">{message.author_name}</span>
                        </button>
                      ) : (
                        <span className="flex min-w-0 items-center gap-2 font-semibold">
                          {message.user_id !== me && <Face name={message.author_name} className="size-6" />}
                          <span className="truncate">{message.user_id === me ? "You" : message.author_name}</span>
                        </span>
                      )}
                      <time dateTime={message.created_at} className="shrink-0 text-xs text-muted">
                        {time(message.created_at)}
                      </time>
                    </p>
                  )}
                  <div className={`flex w-full items-center gap-0.5 ${message.user_id === me ? "flex-row-reverse" : ""}`}>
                    <p
                      dir="auto"
                      onClick={canLike ? (event) => tap(message.id, event.timeStamp) : undefined}
                      // A double click likes it, rather than selecting a word.
                      onMouseDown={canLike ? (event) => event.detail > 1 && event.preventDefault() : undefined}
                      className={`max-w-[min(85%,65ch)] min-w-0 touch-manipulation rounded-xl px-3.5 py-1.5 break-words whitespace-pre-wrap ${onlyEmojis(message.body) ? "pt-2.5 pb-0.5 text-4xl" : ""} ${message.problem === null ? "opacity-60" : ""} ${
                        message.user_id === me ? "bg-mint" : "bg-paper"
                      }`}
                    >
                      {message.body}
                    </p>
                    {canLike ? (
                      <button
                        aria-label={like?.count ? `Like (${like.count})` : "Like"}
                        aria-pressed={like?.mine ?? false}
                        onClick={() => onLike(message.id, !like?.mine)}
                        className={`flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-lg px-1.5 text-sm hover:text-like ${like?.mine ? "text-like" : "text-line"}`}
                      >
                        <HeartIcon filled={like?.mine} className="size-4.5" />
                        {like && like.count > 0 && <span>{like.count}</span>}
                      </button>
                    ) : (
                      like &&
                      like.count > 0 && (
                        <span role="img" aria-label={like.count === 1 ? "1 like" : `${like.count} likes`} className="flex shrink-0 items-center gap-1 px-1.5 text-sm text-like">
                          <HeartIcon filled className="size-4.5" />
                          {like.count}
                        </span>
                      )
                    )}
                  </div>
                  {message.problem && (
                    <p role="alert" className="mt-1 max-w-[85%] text-right text-sm text-alert">
                      Not sent. {message.problem}
                      {!closed && (
                        <>
                          {" "}
                          <button onClick={() => onResend?.(message as Unsent)} className="font-semibold underline">
                            Try again
                          </button>{" "}
                          <button onClick={() => onDiscard?.(message as Unsent)} className="font-semibold underline">
                            Remove
                          </button>
                        </>
                      )}
                    </p>
                  )}
                </div>
                {guest && tipUnder === message.id && <GuestTip />}
              </Fragment>
            );
          })}
          {newFriends.map(({ id, nickname }) => (
            <p key={id} className="mt-3.5 text-center text-sm break-words text-muted">
              You and <strong>{nickname}</strong> are friends now
            </p>
          ))}
          {requests.length > 0 && (
            <div className="mt-3.5">
              <FriendRequests requests={requests} onAnswer={onAnswer} />
            </div>
          )}
        </div>
      </div>
      {/* Always there, so the messages don't jump when someone starts typing. */}
      {!closed && <p className="mx-auto h-7 w-full max-w-4xl shrink-0 truncate px-4 text-sm text-muted sm:px-6">{typingLabel(typing)}</p>}
      {!closed && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setPicking(false);
          }}
          className="mx-auto w-full max-w-4xl p-3 pt-1 sm:px-6 sm:pb-6"
        >
          {picking && (
            <div
              id="emojis"
              role="group"
              aria-label="Emojis"
              className="mb-2 grid max-h-[min(11rem,30svh)] grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] overflow-y-auto rounded-xl border border-line bg-paper p-1.5"
            >
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  // Keeps the cursor in the message.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => addEmoji(emoji)}
                  className="h-11 rounded-lg text-2xl leading-none hover:bg-curb"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-2">
            <button
              type="button"
              aria-label="Emojis"
              title="Emojis"
              aria-expanded={picking}
              aria-controls="emojis"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                // On a phone the emojis take the place of the keyboard.
                if (!picking && matchMedia("(pointer: coarse)").matches) box.current?.blur();
                setPicking(!picking);
              }}
              className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-curb hover:text-ink aria-expanded:bg-curb aria-expanded:text-ink"
            >
              <SmileIcon className="size-6" />
            </button>
            <textarea
              ref={box}
              value={draft}
              onChange={(event) => write(event.target.value)}
              onSelect={({ currentTarget }) => {
                caret.current = [currentTarget.selectionStart, currentTarget.selectionEnd];
              }}
              onKeyDown={onKeyDown}
              maxLength={LONGEST}
              rows={1}
              dir="auto"
              aria-label="Message"
              placeholder="Write a message"
              className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-line bg-paper px-3.5 py-2.5 placeholder:text-muted"
            />
            <button
              disabled={!draft.trim()}
              className="h-11 rounded-lg bg-night px-4 font-bold text-white hover:bg-night-soft disabled:bg-curb disabled:text-muted"
            >
              Send
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
