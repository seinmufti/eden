import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Face, Wordmark } from "@/components/Faces";
import { BlockedPeople } from "@/components/BlockedPeople";
import { Entrance } from "@/components/Entrance";
import { FriendsList } from "@/components/FriendsList";
import { Front } from "@/components/Front";
import { LogOut } from "@/components/LogOut";
import { RoomsAndLive } from "@/components/RoomsAndLive";
import { callAs } from "@/lib/db";
import { emailIsSetUp } from "@/lib/email";
import { missingEnv } from "@/lib/env";
import type { Person, RoomSummary } from "@/lib/types";
import { getVisitor } from "@/lib/visitor";

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-6 py-16">
      <h1 className="text-4xl font-semibold">{title}</h1>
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
        <p className="text-muted">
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
        <p className="text-muted">
          {until
            ? `This ends on ${new Date(until).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" })} UTC.`
            : "This ban is permanent."}
        </p>
      </Notice>
    );
  }

  if (!visitor || !status) {
    return (
      <Front>
        <Entrance email={emailIsSetUp()} />
      </Front>
    );
  }

  const [rooms, blocked] = await Promise.all([
    callAs<RoomSummary[]>(visitor.id, "list_rooms"),
    callAs<Person[]>(visitor.id, "my_blocks"),
  ]);
  after(() => callAs(null, "clean_up_if_due"));

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2 text-lg font-bold sm:gap-2.5">
          <Wordmark className="mr-auto shrink-0 text-xl sm:text-2xl" />
          <Face name={status.nickname} className="size-8" />
          <span className="min-w-0 truncate">Hi, {status.nickname}.</span>
          {status.is_admin && (
            <Link href="/admin" className="shrink-0 text-base underline">
              Review reports
            </Link>
          )}
          <LogOut guest={!status.email} />
        </div>
        <Link
          href="/meet"
          className="group flex min-h-24 items-stretch overflow-hidden rounded-xl bg-night text-2xl leading-none font-extrabold text-white sm:min-h-28 sm:text-3xl"
        >
          <span className="flex flex-1 items-center px-5 transition-colors group-hover:bg-night-soft sm:px-8">Meet someone</span>
          <span aria-hidden="true" className="flex items-center pr-5 transition-colors group-hover:bg-night-soft sm:pr-10">
            <Face name="mint174" className="mb-5 size-16 transition-[translate] duration-500 group-hover:translate-x-3 sm:size-20" />
            <Face name="pink228" left className="mt-5 -ml-3 size-16 transition-[translate] duration-500 group-hover:-translate-x-3 sm:size-20" />
          </span>
        </Link>
      </div>
      <RoomsAndLive rooms={rooms} />
      {status.email && <FriendsList />}
      {status.email && <p className="text-sm break-words text-muted">Logged in as {status.email}</p>}
      {!status.email && emailIsSetUp() && (
        <Link href="/register" className="flex items-center justify-between gap-4 rounded-xl bg-paper p-4 font-semibold hover:bg-curb">
          You&apos;re a guest. Register to keep your nickname
          <span aria-hidden="true">→</span>
        </Link>
      )}
      {blocked.length > 0 && <BlockedPeople people={blocked} />}
    </main>
  );
}
