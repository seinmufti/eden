import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Account } from "@/components/Account";
import { Bloom, Stroller, Wordmark } from "@/components/Bloom";
import { BlockedPeople } from "@/components/BlockedPeople";
import { Entrance } from "@/components/Entrance";
import { FriendsList } from "@/components/FriendsList";
import { RoomsAndLive } from "@/components/RoomsAndLive";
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
      <Notice title="Stroll isn't set up yet">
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
      <Notice title="You're banned from Stroll">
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
      <main className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-6 px-5 py-8 sm:grid-cols-2 sm:gap-10 lg:gap-20">
        <div className="flex flex-col gap-5">
          <h1>
            <Wordmark className="text-[min(7rem,27svw)] leading-[1.2] text-bloom sm:text-[min(9rem,15svw)]" />
          </h1>
          <p className="max-w-sm text-xl text-balance sm:text-2xl">Go for a wander and meet someone new, in a room or one on one.</p>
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
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 px-5 py-10 sm:px-6">
      <div className="flex flex-col gap-6">
        <Wordmark className="text-5xl leading-[1.15] text-bloom" />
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
          <svg viewBox="0 0 600 260" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" className="absolute inset-0 size-full">
            <path d="M-40 290C160 170 300 300 440 215S560 90 660 70" fill="none" stroke="#f0aa1c" strokeWidth="64" />
          </svg>
          <Stroller name="juniper" shoes="#0f2419" className="absolute top-3 right-3 h-28 sm:top-5 sm:right-10 sm:h-52" />
          <Stroller name="moss" tone={2} shoes="#ff7d5c" className="absolute top-3 right-28 h-20 sm:top-14 sm:right-56 sm:h-36" />
          <span className="relative">Meet someone</span>
        </Link>
      </div>
      <RoomsAndLive rooms={rooms} />
      {status.email && <FriendsList />}
      {(status.email || emailIsSetUp()) && <Account email={status.email} />}
      {blocked.length > 0 && <BlockedPeople people={blocked} />}
    </main>
  );
}
