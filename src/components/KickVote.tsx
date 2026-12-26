import { useState } from "react";
import { call } from "@/lib/call";
import { explain } from "@/lib/errors";
import type { Vote } from "@/lib/types";
import { Face } from "./Faces";

/** The vote on whether someone has to leave. The person it's about never gets it. */
export function KickVote({ vote, roomId }: { vote: Vote; roomId: string }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = vote.mine ?? chosen;

  async function choose(kick: boolean) {
    setChosen(kick);
    setError(null);
    const { error } = await call("vote_kick", { room: roomId, vote: vote.id, kick });
    if (!error) return;
    setChosen(null);
    setError(explain(error));
  }

  return (
    <section aria-label="Vote to kick" className="shrink-0 border-b border-white/15 bg-night px-4 py-3 text-sm text-white sm:px-6">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
        <Face name={vote.nickname} className="size-9" />
        <div role="status" className="min-w-0 flex-1 basis-40 break-words">
          <p className="text-base">
            {vote.result === "kicked" ? (
              <>
                <strong>{vote.nickname}</strong> was kicked
              </>
            ) : vote.result === "stays" ? (
              <>
                <strong>{vote.nickname}</strong> stays
              </>
            ) : (
              <>
                Kick <strong>{vote.nickname}</strong>?
              </>
            )}
          </p>
          {!vote.result && (
            <p className="text-white/75">
              {vote.yes} of {vote.needed} votes needed
              {mine !== null && ` · You voted to ${mine ? "kick" : "keep"}`}
            </p>
          )}
        </div>
        {!vote.result && vote.may_vote && mine === null && (
          <div className="flex gap-2">
            <button onClick={() => choose(true)} className="h-10 rounded-lg bg-[#d62f49] px-5 font-semibold hover:bg-[#b8203f]">
              Kick
            </button>
            <button onClick={() => choose(false)} className="h-10 rounded-lg bg-white px-5 font-semibold text-ink hover:bg-curb">
              Keep
            </button>
          </div>
        )}
        {!vote.result && <span className="w-8 text-right tabular-nums">{vote.seconds}s</span>}
      </div>
      {error && (
        <p role="alert" className="mx-auto mt-2 max-w-4xl text-pink">
          {error}
        </p>
      )}
    </section>
  );
}
