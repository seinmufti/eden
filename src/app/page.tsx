import Link from "next/link";
import { after, connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { Account } from "@/components/Account";
import { Bloom } from "@/components/Bloom";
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
      <main className="mx-auto grid w-full max-w-4xl flex-1 items-center gap-6 px-5 py-8 sm:grid-cols-2 sm:gap-10 lg:gap-20">
        <div className="flex flex-col gap-5">
          <h1 className="font-display text-6xl leading-none font-extrabold tracking-tight text-bloom sm:text-7xl lg:text-8xl">
            Eden
          </h1>
          <p className="max-w-sm text-balance sm:text-lg">Meet someone new. Drop into a room or get paired with a stranger.</p>
        </div>
        <div className="rounded-3xl bg-bed p-5 sm:p-6">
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
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-6 sm:px-6">
      <div className="flex flex-col gap-4">
        <p className="flex items-center gap-2.5 font-display text-lg font-semibold">
          <Bloom name={status.nickname} className="size-8" />
          <span className="min-w-0 break-words">Hi, {status.nickname}.</span>
          {status.is_admin && (
            <Link href="/admin" className="ml-auto text-base underline">
              Review reports
            </Link>
          )}
        </p>
        <Link
          href="/meet"
          className="group relative flex min-h-24 items-center overflow-hidden rounded-3xl bg-bloom px-6 font-display text-2xl leading-none font-bold text-soil transition-colors hover:bg-bloom-bright sm:min-h-28 sm:px-8 sm:text-3xl"
        >
          <Bloom name="juniper" className="absolute -top-5 -right-5 size-28 transition-[rotate] duration-700 group-hover:rotate-45 sm:size-36" />
          <Bloom name="moss" tone={2} className="absolute top-6 hidden transition-[rotate] duration-700 group-hover:-rotate-45 sm:right-36 sm:block sm:size-16" />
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
