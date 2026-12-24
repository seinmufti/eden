import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Account } from "@/components/Account";
import { Bloom, RoomFlower, roomColor } from "@/components/Bloom";
import { BlockedPeople } from "@/components/BlockedPeople";
import { Entrance } from "@/components/Entrance";
import { FriendsList } from "@/components/FriendsList";
import { callAs } from "@/lib/db";
import { emailIsSetUp } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import type { Person, RoomSummary } from "@/lib/types";
import { getVisitor } from "@/lib/visitor";

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="font-display text-4xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  await connection();

  const missing = missingEnv();
  if (missing.length) {
    return (
      <Notice title="Eden isn't set up yet">
        <p className="text-mist">
          {process.env.NODE_ENV === "development"
            ? "Copy .env.example to .env.local and fill in:"
            : "Check back soon."}
        </p>
        {process.env.NODE_ENV === "development" && (
          <ul className="flex flex-col gap-1 font-mono text-sm">
            {missing.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        )}
      </Notice>
    );
  }

  const visitor = await getVisitor();
  const status = visitor?.status;

  if (status?.ban) {
    const until = status.ban.expires_at;
    return (
      <Notice title="You're banned from Eden">
        <p>{status.ban.reason}</p>
        <p className="text-mist">
          {until
            ? `This ends on ${new Date(until).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC.`
            : "This ban is permanent."}
        </p>
      </Notice>
    );
  }

  if (!visitor || !status) {
    return (
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-12 px-6 py-16 md:grid-cols-2 md:gap-20">
        <div className="flex flex-col gap-5">
          <h1 className="font-display text-8xl font-extrabold tracking-tight text-bloom md:text-[10rem] md:leading-none">
            Eden
          </h1>
          <p className="max-w-sm text-2xl">Meet someone new. Drop into a room or get paired with a stranger.</p>
        </div>
        <div className="rounded-[2rem] bg-bed p-6 sm:p-8">
          <Entrance email={emailIsSetUp()} />
        </div>
      </main>
    );
  }

  const [rooms, blocked] = await Promise.all([
    callAs<RoomSummary[]>(visitor.id, "list_rooms"),
    callAs<Person[]>(visitor.id, "my_blocks"),
  ]);
  after(() => callAs(null, "clean_up_if_due"));

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-12 px-5 py-10 sm:px-6">
      <div className="flex flex-col gap-6">
        <p className="flex items-center gap-3 font-display text-2xl font-semibold">
          <Bloom name={status.nickname} className="size-12" />
          <span className="min-w-0 break-words">Hi, {status.nickname}.</span>
          {status.is_admin && (
            <Link href="/admin" className="ml-auto text-base underline">
              Review reports
            </Link>
          )}
        </p>
        <Link
          href="/meet"
          className="group relative flex min-h-56 items-end overflow-hidden rounded-[2rem] bg-bloom p-7 font-display text-5xl leading-none font-extrabold text-soil transition-colors hover:bg-bloom-bright sm:min-h-64 sm:p-9 sm:text-7xl"
        >
          <Bloom name="juniper" className="absolute -top-12 -right-12 size-44 transition-[rotate] duration-700 group-hover:rotate-45 sm:size-72" />
          <Bloom name="moss" tone={2} className="absolute top-5 right-44 size-20 transition-[rotate] duration-700 group-hover:-rotate-45 sm:right-72 sm:size-28" />
          <span className="relative">Meet someone</span>
        </Link>
      </div>
      <section className="flex flex-col gap-4">
        <h1 className="font-display text-3xl font-bold">Rooms</h1>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {rooms.map((room) => (
            <li key={room.id}>
              <Link
                href={`/room/${room.id}`}
                style={{ background: roomColor(room.name) }}
                className="group flex h-full min-h-44 flex-col rounded-3xl p-5 text-soil transition-transform hover:-translate-y-1 active:translate-y-0"
              >
                <RoomFlower
                  people={room.people}
                  limit={room.limit}
                  className="mb-auto size-16 self-end transition-[rotate] duration-700 group-hover:rotate-90 sm:size-20"
                />
                <span className="mt-4 font-display text-xl leading-tight font-bold sm:text-2xl">{room.name}</span>
                <span className="font-medium tabular-nums">
                  {room.people}/{room.limit}
                  <span className="sr-only"> people</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {status.email && <FriendsList />}
      {(status.email || emailIsSetUp()) && <Account email={status.email} />}
      {blocked.length > 0 && <BlockedPeople people={blocked} />}
    </main>
  );
}
