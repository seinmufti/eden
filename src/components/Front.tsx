import type { ReactNode } from "react";
import { callAs } from "@/lib/db";
import { Face, Wordmark } from "./Faces";
import { OnlineCount } from "./OnlineCount";

/** The look of the pages where people come in: Stroll on one side, a form on the other. */
export async function Front({ children }: { children: ReactNode }) {
  const online = Number(await callAs(null, "online_count"));
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] sm:grid-cols-2 sm:grid-rows-1">
      <div className="flex flex-col justify-between gap-5 bg-night pt-5 text-white sm:gap-8 sm:pt-[12svh]">
        <div className="flex flex-col items-start gap-4 px-5 sm:px-8 lg:px-14">
          <h1 className="text-5xl sm:text-6xl lg:text-7xl">
            <Wordmark bare />
          </h1>
          <p className="max-w-sm text-balance sm:text-lg">Bump into someone new. Step into a room or get paired with a stranger.</p>
          <OnlineCount initial={online} />
        </div>
        <div aria-hidden="true" className="relative h-[min(17rem,36svh)] overflow-hidden max-sm:h-16">
          <Face name="wren" className="absolute top-0 left-[58%] h-[38%] animate-pass [animation-delay:-9s] [animation-duration:22s] max-sm:hidden" />
          <Face name="mint174" className="absolute top-[14%] left-[14%] h-[58%] animate-pass [animation-delay:-4s] max-sm:top-0 max-sm:h-[72%]" />
          <Face name="pink228" left className="absolute top-[36%] left-[34%] h-[60%] animate-pass [animation-delay:-7s] [animation-direction:reverse] max-sm:top-[20%] max-sm:h-[72%]" />
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-6 short:py-3 sm:px-8">
        <div className="w-full max-w-sm rounded-xl bg-paper p-5 sm:p-6">
          {children}
        </div>
      </div>
    </main>
  );
}
