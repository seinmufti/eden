"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { call } from "@/lib/call";
import type { LiveNow, RoomSummary } from "@/lib/types";
import { Bloom, RoomFlower, roomColor } from "./Bloom";

const REFRESH_MS = 5000;
const FLOWERS_SHOWN = 6;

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

/** The room tiles and the "Live now" sidebar, which update together. */
export function RoomsAndLive({ rooms }: { rooms: RoomSummary[] }) {
  const live = useLiveNow();
  const busy = live?.rooms.filter((room) => room.people > 0) ?? [];
  const matches = (["voice", "text"] as const).filter(
    (mode) => live && live.matches[mode].searching + live.matches[mode].chatting > 0,
  );

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[1fr_19rem] lg:gap-8">
      <section aria-label="Rooms" className="flex flex-col gap-4">
        <h1 className="font-display text-3xl font-bold">Rooms</h1>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {rooms.map((room) => {
            const people = live?.rooms.find(({ id }) => id === room.id)?.people ?? room.people;
            return (
              <li key={room.id}>
                <Link
                  href={`/room/${room.id}`}
                  style={{ background: roomColor(room.name) }}
                  className="group flex h-full min-h-44 flex-col rounded-3xl p-5 text-soil transition-transform hover:-translate-y-1 active:translate-y-0"
                >
                  <RoomFlower
                    people={people}
                    limit={room.limit}
                    className="mb-auto size-16 self-end transition-[rotate] duration-700 group-hover:rotate-90 sm:size-20"
                  />
                  <span className="mt-4 font-display text-xl leading-tight font-bold sm:text-2xl">{room.name}</span>
                  <span className="font-medium tabular-nums">
                    {people}/{room.limit}
                    <span className="sr-only"> people</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <aside aria-labelledby="live-now" className="flex flex-col gap-5 rounded-[2rem] bg-bed p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 id="live-now" className="flex items-center gap-2.5 font-display text-2xl font-bold">
            <span aria-hidden="true" className="size-2.5 animate-pulse rounded-full bg-[#c0e85a]" />
            Live now
          </h2>
          {live && <p className="text-mist tabular-nums">{live.online} online</p>}
        </div>

        {matches.length > 0 && (
          <ul className="flex flex-col gap-1">
            {matches.map((mode) => {
              const { searching, chatting } = live!.matches[mode];
              return (
                <li key={mode}>
                  <Link href="/meet" className="-mx-2 flex justify-between gap-3 rounded-2xl px-2 py-2 hover:bg-edge">
                    <span className="font-semibold">{mode === "voice" ? "Voice matches" : "Text matches"}</span>
                    <span className="text-right text-mist tabular-nums">
                      {[searching > 0 && `${searching} searching`, chatting > 0 && `${chatting} chatting`]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {busy.length > 0 && (
          <ul className="flex flex-col gap-1">
            {busy.map((room) => (
              <li key={room.id}>
                <Link href={`/room/${room.id}`} className="-mx-2 flex flex-col gap-1.5 rounded-2xl px-2 py-2 hover:bg-edge">
                  <span className="flex items-center gap-2 font-semibold">
                    <span aria-hidden="true" style={{ background: roomColor(room.name) }} className="size-3 rounded-full" />
                    <span className="min-w-0 flex-1 truncate">{room.name}</span>
                    <span className="font-normal text-mist tabular-nums">
                      {room.people}/{room.limit}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1" aria-hidden="true">
                    {room.names.slice(0, FLOWERS_SHOWN).map((name, index) => (
                      <Bloom key={`${name}-${index}`} name={name} className="size-8 animate-pop" />
                    ))}
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-mist">{room.names.join(", ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {live && busy.length === 0 && matches.length === 0 && (
          <p className="text-mist">It&apos;s quiet out. Join a room and others will see you here.</p>
        )}
      </aside>
    </div>
  );
}
