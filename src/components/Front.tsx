import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { callAs } from "@/lib/db";
import { Wordmark } from "./Faces";
import { OnlineCount } from "./OnlineCount";
import { Passersby } from "./Passersby";

/** The look of the pages where people come in: Stroll on one side, a form on the other. */
export async function Front({ children }: { children: ReactNode }) {
  const online = Number(await callAs(null, "online_count"));
  const seed = randomUUID().slice(0, 8);
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] sm:grid-cols-2 sm:grid-rows-1">
      <div className="flex min-w-0 flex-col bg-night text-white">
        <h1 className="px-5 pt-5 text-3xl sm:px-[clamp(1.5rem,4vw,5rem)] sm:pt-[min(3.5rem,6svh)] lg:text-4xl">
          <Wordmark bare />
        </h1>
        <div className="my-auto flex flex-col items-start gap-3 px-5 py-5 sm:gap-[min(1.75rem,3.5svh)] sm:px-[clamp(1.5rem,4vw,5rem)] sm:py-4">
          <p className="text-[clamp(1.75rem,min(4.6vw,10svh),5.5rem)] leading-[1.05] font-black tracking-tight text-balance">Bump into someone new.</p>
          {/* The noun as Webster's Dictionary of 1913 has it, which is in the public domain. */}
          <div className="max-w-md border-l-4 border-mint pl-4 text-sm leading-snug sm:text-base lg:text-lg short:hidden">
            <p>
              <dfn className="font-bold not-italic">stroll</dfn> <span className="text-white/70 italic">noun</span>
            </p>
            <p className="text-balance">A wandering on foot; an idle and leisurely walk; a ramble.</p>
            <p className="mt-1 text-sm text-white/70">Webster&apos;s Dictionary, 1913</p>
          </div>
          <OnlineCount initial={online} />
        </div>
        <Passersby seed={seed} />
      </div>
      <div className="flex items-center justify-center px-5 py-6 short:py-3 sm:px-8">
        <div className="w-full max-w-md rounded-2xl bg-paper p-5 sm:p-8 short:sm:p-5">
          {children}
        </div>
      </div>
    </main>
  );
}
