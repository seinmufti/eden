"use client";

import Link from "next/link";
import { Fragment, useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from "react";
import { EMOJIS, onlyEmojis } from "@/lib/emojis";
import { mentionAt, mentionedIn, splitMentions } from "@/lib/mentions";
import { Face } from "./Faces";
import { FriendRequests } from "./FriendRequests";
import { HeartIcon, ReplyIcon, SmileIcon } from "./icons";
import { MessageMenu, type Choice } from "./MessageMenu";
import type { Like, Message, Person, Quote, Unsent } from "@/lib/types";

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
const HOLD_MS = 450;
const HOLD_STRAY = 10; // How many pixels a finger may move and still be holding.
const TIP_EVERY_MS = 10 * 60_000;
const NONE_UNSENT: Unsent[] = [];
const NOBODY: Person[] = [];
const nothing = () => {};

export type ChatHandle = {
  /** Writes "@name" where the cursor is. */
  mention: (person: Person) => void;
};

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
  ref,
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
  people = NOBODY,
}: {
  ref?: Ref<ChatHandle>;
  messages: Message[];
  unsent?: Unsent[];
  likes: ReadonlyMap<number, Like>;
  me: string;
  closed: boolean;
  empty: string;
  /** Names of the others who are typing. */
  typing: string[];
  onSend: (body: string, mentions: Person[], reply: Quote | null) => void;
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
  /** Who can be mentioned. */
  people?: Person[];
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
  const [reply, setReply] = useState<Message | null>(null);
  const [menu, setMenu] = useState<{ message: Message; x: number; y: number } | null>(null);
  const hold = useRef<{ x: number; y: number; opened: boolean; timer?: ReturnType<typeof setTimeout> }>({ x: 0, y: 0, opened: false });
  const lastTap = useRef({ id: 0, at: 0 });
  const caret = useRef([0, 0]); // Where the next emoji or name goes.

  // The "@na" being typed, and the people it could be. Escape or a pick closes the list for that "@".
  const [naming, setNaming] = useState<ReturnType<typeof mentionAt>>(null);
  const [settled, setSettled] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const picked = useRef(new Set<string>());
  const suggested =
    naming && naming.start !== settled ? people.filter(({ nickname }) => nickname.toLowerCase().startsWith(naming.name.toLowerCase())) : [];
  const chosen = suggested[Math.min(active, suggested.length - 1)];

  useEffect(() => {
    if (atBottom.current) list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages, unsent, picking, requests.length, newFriends.length, guest, tipUnder, suggested.length, reply]);

  function submit() {
    const body = draft.trim();
    if (!body) return;
    // Ready for the next message, also after pressing Send. With the emojis open on a phone, the keyboard stays away.
    if (!picking || !matchMedia("(pointer: coarse)").matches) box.current?.focus();
    atBottom.current = true;
    setDraft("");
    follow("", 0);
    onSend(body, mentionedIn(body, people, picked.current), reply);
    setReply(null);
    picked.current.clear();
  }

  /** Two quick taps or clicks on a message. Not every phone reports those as a double click. */
  function tap(id: number, at: number) {
    const twice = lastTap.current.id === id && at - lastTap.current.at < DOUBLE_MS;
    lastTap.current = twice ? { id: 0, at: 0 } : { id, at };
    if (twice && !likes.get(id)?.mine) onLike(id, true);
  }

  // Some phones open the menu for a right click by themselves when a message is held, and iPhones don't.
  function startHold(message: Message, { pointerType, clientX: x, clientY: y }: PointerEvent) {
    clearTimeout(hold.current.timer);
    hold.current = { x, y, opened: false };
    if (pointerType !== "touch") return;
    hold.current.timer = setTimeout(() => {
      hold.current.opened = true;
      openMenu(message, x, y);
    }, HOLD_MS);
  }

  const endHold = () => clearTimeout(hold.current.timer);

  const openMenu = (message: Message, x: number, y: number) => setMenu((current) => current ?? { message, x, y });

  function choicesFor({ id, user_id }: Message) {
    const theirs = user_id !== me;
    const choices: Choice[] = [];
    if (!closed && id > 0) choices.push("Reply");
    if (!closed && people.some((person) => person.id === user_id)) choices.push("Mention");
    if (!closed && theirs) choices.push(likes.get(id)?.mine ? "Unlike" : "Like");
    choices.push("Copy");
    if (theirs && user_id) choices.push("Block or report");
    return choices;
  }

  function answer(message: Message) {
    setReply(message);
    box.current?.focus();
  }

  function choose(choice: Choice, message: Message) {
    const { id, user_id, author_name, body } = message;
    if (choice === "Reply") answer(message);
    else if (choice === "Mention") {
      const person = people.find((other) => other.id === user_id);
      if (person) mention(person);
    } else if (choice === "Copy") void navigator.clipboard?.writeText(body).catch(nothing);
    else if (choice === "Block or report") onPerson({ id: user_id!, nickname: author_name });
    else onLike(id, choice === "Like");
  }

  function showMessage(id: number) {
    const row = document.getElementById(`message-${id}`);
    row?.scrollIntoView({ block: "center" });
    row?.animate([{ opacity: 0.2 }, { opacity: 1 }], 800);
  }

  function write(text: string) {
    setDraft(text);
    onTyping(text.trim() !== "");
  }

  /** Keeps the list of names in step with the text before the cursor. */
  function follow(text: string, cursor: number) {
    const next = mentionAt(text, cursor);
    if (next?.start !== naming?.start || next?.name !== naming?.name) {
      setNaming(next);
      setActive(0);
    }
    if (!next) setSettled(null);
  }

  /** Returns whether it still fit. */
  function insert(added: string, start: number, end: number, focus = false) {
    const text = draft.slice(0, start) + added + draft.slice(end);
    if (text.length > LONGEST) return false;
    const after = start + added.length;
    caret.current = [after, after];
    write(text);
    // Only while typing, because some phones open the keyboard for this.
    requestAnimationFrame(() => {
      if (focus) box.current?.focus();
      if (document.activeElement === box.current) box.current?.setSelectionRange(after, after);
    });
    return true;
  }

  const selection = () => caret.current.map((at) => Math.min(at, draft.length));

  function addEmoji(emoji: string) {
    const [start, end] = selection();
    insert(emoji, start, end);
  }

  function addName({ id, nickname }: Person, start: number, end: number) {
    const space = start > 0 && !/\s/.test(draft[start - 1]) ? " " : "";
    if (!insert(`${space}@${nickname} `, start, end, true)) return;
    picked.current.add(id);
    setNaming(null);
    setSettled(start + space.length);
  }

  const pick = (person: Person) => naming && addName(person, naming.start, naming.start + 1 + naming.name.length);

  function mention(person: Person) {
    const [start, end] = selection();
    addName(person, start, end);
  }

  useImperativeHandle(ref, () => ({ mention }));

  function onKeyDown(event: KeyboardEvent) {
    if (chosen && !event.nativeEvent.isComposing) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
      const picks = (event.key === "Enter" || event.key === "Tab") && !event.shiftKey;
      if (step || picks || event.key === "Escape") {
        event.preventDefault();
        if (step) setActive((suggested.indexOf(chosen) + step + suggested.length) % suggested.length);
        else if (picks) pick(chosen);
        else setSettled(naming!.start);
        return;
      }
    }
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
            const { reply: quote } = message;
            const forMe = quote?.user_id === me || message.mentions?.some(({ id }) => id === me);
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
                  {quote && (
                    <button
                      aria-label={`Reply to ${quote.user_id === me ? "you" : quote.author_name}: ${quote.body}`}
                      disabled={!messages.some(({ id }) => id === quote.id)}
                      onClick={() => showMessage(quote.id)}
                      className="mt-1 mb-1 flex max-w-[min(85%,65ch)] gap-1.5 border-l-2 border-line pl-2 text-left text-sm text-muted enabled:hover:text-ink"
                    >
                      <span className="max-w-[50%] shrink-0 truncate font-semibold">{quote.user_id === me ? "You" : quote.author_name}</span>
                      <span dir="auto" className="truncate">
                        {quote.body}
                      </span>
                    </button>
                  )}
                  <div
                    id={`message-${message.id}`}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      openMenu(message, event.clientX, event.clientY);
                    }}
                    onPointerDown={(event) => startHold(message, event)}
                    onPointerMove={({ clientX, clientY }) => Math.hypot(clientX - hold.current.x, clientY - hold.current.y) > HOLD_STRAY && endHold()}
                    onPointerUp={endHold}
                    onPointerCancel={endHold}
                    // Letting go would otherwise click what is under the finger.
                    onTouchEnd={(event) => hold.current.opened && event.cancelable && event.preventDefault()}
                    className={`flex w-full items-center gap-0.5 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none] ${message.user_id === me ? "flex-row-reverse" : ""}`}
                  >
                    <p
                      dir="auto"
                      onClick={canLike ? (event) => tap(message.id, event.timeStamp) : undefined}
                      // A double click likes it, rather than selecting a word.
                      onMouseDown={canLike ? (event) => event.detail > 1 && event.preventDefault() : undefined}
                      className={`max-w-[min(85%,65ch)] min-w-0 touch-manipulation rounded-xl px-3.5 py-1.5 break-words whitespace-pre-wrap ${onlyEmojis(message.body) ? "pt-2.5 pb-0.5 text-4xl" : ""} ${message.problem === null ? "opacity-60" : ""} ${
                        message.user_id === me ? "bg-mint" : forMe ? "bg-pink/40" : "bg-paper"
                      }`}
                    >
                      {message.mentions?.length
                        ? splitMentions(message.body, message.mentions).map(({ text, person }, part) =>
                            person ? (
                              <strong key={part} className={message.user_id === me ? "" : "text-alert"}>
                                {text}
                              </strong>
                            ) : (
                              text
                            ),
                          )
                        : message.body}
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
                    {!closed && message.id > 0 && (
                      <button
                        aria-label="Reply"
                        title="Reply"
                        onClick={() => answer(message)}
                        className="flex size-9 shrink-0 items-center justify-center rounded-lg text-line hover:text-ink"
                      >
                        <ReplyIcon className="size-4.5" />
                      </button>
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
            if (event.key !== "Escape") return;
            if (picking) setPicking(false);
            else if (!event.defaultPrevented) setReply(null);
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
          {chosen && (
            <ul id="names" role="listbox" aria-label="People to mention" className="mb-2 max-h-[min(13rem,30svh)] overflow-y-auto rounded-xl border border-line bg-paper p-1.5">
              {suggested.map((person) => (
                <li
                  key={person.id}
                  id={`name-${person.id}`}
                  role="option"
                  aria-selected={person === chosen}
                  // Keeps the cursor in the message.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(person)}
                  className="flex h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 font-semibold hover:bg-curb aria-selected:bg-curb"
                >
                  <Face name={person.nickname} className="size-7 shrink-0" />
                  <span className="truncate">{person.nickname}</span>
                </li>
              ))}
            </ul>
          )}
          {reply && (
            <div className="mb-2 flex items-center rounded-xl border border-line bg-paper pl-3.5 text-sm">
              <p className="min-w-0 flex-1 py-1.5">
                <span className="block truncate font-semibold">Replying to {reply.user_id === me ? "yourself" : reply.author_name}</span>
                <span dir="auto" className="block truncate text-muted">
                  {reply.body}
                </span>
              </p>
              <button
                type="button"
                aria-label="Cancel reply"
                // Keeps the cursor in the message.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setReply(null)}
                className="size-11 shrink-0 rounded-xl text-xl leading-none text-muted hover:bg-curb hover:text-ink"
              >
                ×
              </button>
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
              onChange={({ target }) => {
                write(target.value);
                follow(target.value, target.selectionStart);
              }}
              onSelect={({ currentTarget }) => {
                caret.current = [currentTarget.selectionStart, currentTarget.selectionEnd];
                follow(currentTarget.value, currentTarget.selectionStart);
              }}
              onKeyDown={onKeyDown}
              maxLength={LONGEST}
              rows={1}
              dir="auto"
              aria-label="Message"
              aria-autocomplete="list"
              aria-controls={chosen && "names"}
              aria-activedescendant={chosen && `name-${chosen.id}`}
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
      {menu && (
        <MessageMenu
          x={menu.x}
          y={menu.y}
          choices={choicesFor(menu.message)}
          onChoose={(choice) => choose(choice, menu.message)}
          onClose={() => setMenu(null)}
        />
      )}
    </section>
  );
}
