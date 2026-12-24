import { Suspense } from "react";
import { Meet } from "@/components/Meet";
import { voiceIsSetUp } from "@/lib/livekit";
import { requireVisitor } from "@/lib/visitor";

export default function MeetPage() {
  return (
    <Suspense fallback={<main aria-busy="true" className="flex-1" />}>
      <MeetContent />
    </Suspense>
  );
}

async function MeetContent() {
  const { id } = await requireVisitor();
  return <Meet me={id} voice={voiceIsSetUp()} />;
}
