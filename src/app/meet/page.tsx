import { Suspense } from "react";
import { Meet } from "@/components/Meet";
import { accountsFor } from "@/lib/email";
import { voiceIsSetUp } from "@/lib/livekit";
import { HIDDEN } from "@/lib/site";
import { requireVisitor } from "@/lib/visitor";

export const metadata = HIDDEN;

type Props = { searchParams: Promise<{ by?: string | string[] }> };

export default function MeetPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <MeetContent searchParams={searchParams} />
    </Suspense>
  );
}

async function MeetContent({ searchParams }: Props) {
  const [{ id, status }, { by }] = await Promise.all([requireVisitor(), searchParams]);
  const mode = by === "voice" && voiceIsSetUp() ? "voice" : "text";
  return <Meet key={mode} me={id} nickname={status.nickname} mode={mode} accounts={accountsFor(status)} />;
}
