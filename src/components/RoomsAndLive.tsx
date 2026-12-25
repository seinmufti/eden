"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { call } from "@/lib/call";
import type { LiveNow, MatchMode, RoomSummary } from "@/lib/types";
import { Face, roomColor, Places } from "./Faces";
import { FeedbackIcon, MicIcon } from "./icons";

const REFRESH_MS = 5000;
const FACES_SHOWN = 6;

function useLiveNow() {
  const [live, setLive] = useState<LiveNow | null>(null);
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const { data } = await call<LiveNow>("live_now");
      if (!stopped && data) setLive(data);
    };
    void check();
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return live;
}

/** Starts looking for a stranger straight away. */
function MeetButton({ mode, live }: { mode: MatchMode; live: LiveNow | null }) {
  const voice = mode === "voice";
  const Icon = voice ? MicIcon : FeedbackIcon;
  const { searching = 0, chatting = 0 } = live?.matches[mode] ?? {};
  return (
    <Link
      href={`/meet?by=${mode}`}
      className="group flex min-h-24 flex-1 items-center gap-4 overflow-hidden rounded-2xl bg-night px-5 py-3 text-white transition-colors hover:bg-night-soft sm:min-h-[min(11rem,24svh)] sm:px-6 lg:px-8"
    >
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="text-2xl leading-tight font-extrabold lg:text-[min(2.25rem,8svh)]">
          Meet someone <span className="whitespace-nowrap">by {mode}</span>
        </span>
        <span className="flex items-center gap-2 text-sm font-semibold text-white/75 tabular-nums sm:text-base">
          <Icon className={`size-5 shrink-0 ${voice ? "text-mint" : "text-pink"}`} />
          {live ? `${searching} searching${chatting > 0 ? `, ${chatting} chatting` : ""}` : <>&nbsp;</>}
        </span>
      </span>
      <Face
        name={voice ? "mint826" : "pink6027"}
        left={!voice}
        className="size-16 transition-[scale] duration-300 group-hover:scale-110 sm:size-[min(5.5rem,15svh)] lg:size-[min(7.5rem,17svh)]"
      />
    </Link>
  );
}

/** Everything on the home screen that shows live numbers, which update together. */
export function RoomsAndLive({ rooms, voice }: { rooms: RoomSummary[]; voice: boolean }) {
  const live = useLiveNow();
  const busy = live?.rooms.filter((room) => room.people > 0) ?? [];

  return (
    <div className="flex flex-col gap-7 sm:gap-8">
      <div className="flex gap-3 max-sm:flex-col sm:gap-4">
        {voice && <MeetButton mode="voice" live={live} />}
        <MeetButton mode="text" live={live} />
      </div>
      <section aria-label="Rooms" className="flex flex-col gap-3 sm:gap-4">
        <h1 className="text-xl font-bold sm:text-2xl">Rooms</h1>
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
          {rooms.map((room) => {
            const people = live?.rooms.find(({ id }) => id === room.id)?.people ?? room.people;
            return (
              <li key={room.id}>
                <Link
                  href={`/room/${room.id}`}
                  style={{ background: roomColor(room.name) }}
                  className="flex h-full min-h-20 flex-col justify-between gap-3 rounded-2xl p-4 text-white sm:min-h-36 sm:p-5 transition-[translate,filter] hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0"
                >
                  <span className="text-lg leading-tight font-extrabold sm:text-xl">{room.name}</span>
                  <span className="flex items-center gap-2.5 text-sm font-semibold tabular-nums">
                    <Places people={people} limit={room.limit} className="h-3 flex-1" />
                    <span>
                      {people}/{room.limit}
                      <span className="sr-only"> people</span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <aside aria-labelledby="live-now" className="flex flex-col gap-3 rounded-2xl bg-paper p-4 sm:px-6 sm:py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="live-now" className="flex items-center gap-2 text-lg font-bold">
            <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-go" />
            Live now
          </h2>
          {live && <p className="text-sm text-muted tabular-nums">{live.online} online</p>}
        </div>

        {busy.length > 0 && (
          <ul className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
            {busy.map((room) => (
              <li key={room.id}>
                <Link href={`/room/${room.id}`} className="-mx-2 flex flex-col gap-1 rounded-xl px-2 py-1.5 hover:bg-curb">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden="true" style={{ background: roomColor(room.name) }} className="size-2.5 rounded-[2px]" />
                    <span className="min-w-0 flex-1 truncate">{room.name}</span>
                    <span className="font-normal text-muted tabular-nums">
                      {room.people}/{room.limit}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1" aria-hidden="true">
                    {room.names.slice(0, FACES_SHOWN).map((name, index) => (
                      <Face key={`${name}-${index}`} name={name} className="size-6 animate-pop" />
                    ))}
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-muted">{room.names.join(", ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
