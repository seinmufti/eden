import { randomUUID } from "node:crypto";
import type { ReactNode } from "react";
import { DictionaryEntry } from "./DictionaryEntry";
import { Wordmark } from "./Faces";
import { GuideLinks } from "./GuidePage";
import { InstagramIcon } from "./icons";
import { Passersby } from "./Passersby";

/** The look of the pages where people come in: Stroll on one side, a form on the other. */
export function Front({ children }: { children: ReactNode }) {
  const seed = randomUUID().slice(0, 8);
  return (
    <main className="grid flex-1 grid-rows-[auto_1fr] sm:grid-cols-2 sm:grid-rows-1">
      <div className="flex min-w-0 flex-col bg-night text-white">
        <h1 className="px-5 pt-5 text-3xl sm:px-[clamp(1.5rem,4vw,5rem)] sm:pt-[min(3.5rem,6svh)] lg:text-4xl">
          <Wordmark bare />
        </h1>
        <div className="my-auto flex flex-col items-start gap-3 px-5 py-5 sm:gap-[min(1.75rem,3.5svh)] sm:px-[clamp(1.5rem,4vw,5rem)] sm:py-4">
          <p className="text-[clamp(1.75rem,min(4.6vw,10svh),5.5rem)] leading-[1.05] font-black tracking-tight text-balance">Bump into someone new.</p>
          <DictionaryEntry />
        </div>
        <Passersby seed={seed} />
      </div>
      <div className="flex flex-col items-center justify-center gap-5 px-5 py-6 short:py-3 sm:px-8">
        <div className="w-full max-w-md rounded-2xl bg-paper p-5 sm:p-8 short:sm:p-5">
          {children}
        </div>
        <a
          href="https://www.instagram.com/stroll.chat/"
          target="_blank"
          rel="noopener"
          className="group flex items-center gap-3 rounded-xl bg-paper py-2 pr-4 pl-2 text-sm"
        >
          <span className="flex size-9 items-center justify-center rounded-lg bg-pink text-ink">
            <InstagramIcon className="size-5" />
          </span>
          <span>
            Follow us <strong className="group-hover:underline">@stroll.chat</strong>
          </span>
        </a>
        <GuideLinks className="justify-center" />
      </div>
    </main>
  );
}
