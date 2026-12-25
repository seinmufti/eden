import { SayWord } from "./SayWord";

const TORN =
  "polygon(0 3%, 4% 0, 9% 2.500%, 15% 0.500%, 22% 3%, 29% 1%, 37% 3.500%, 45% 0.500%, 52% 2.500%, 60% 0, 68% 3%, 75% 1%, 83% 3.500%, 91% 0.500%, 100% 2.500%, 99.300% 25%, 100% 50%, 99.200% 76%, 100% 98%, 94% 100%, 87% 97%, 79% 99.500%, 71% 97.500%, 63% 100%, 55% 97%, 46% 99.500%, 38% 97.500%, 30% 100%, 21% 97%, 13% 99.500%, 6% 97.500%, 0 100%, 0.700% 74%, 0 50%, 0.800% 26%)";

/** A scrap torn from a page of Webster's Dictionary of 1913, which is in the public domain. */
export function DictionaryEntry() {
  return (
    <div
      style={{ clipPath: TORN }}
      className="w-full max-w-[30rem] -rotate-1 bg-[#f6f0e1] px-5 pt-4 pb-2 font-serif text-sm leading-normal text-ink sm:text-base sm:leading-normal short:hidden"
    >
      <div className="flex items-center gap-3">
        <p>
          <dfn className="bg-mint px-1.5 text-2xl font-bold not-italic">stroll</dfn> <span className="ml-1">/strōl/</span>{" "}
          <i className="ml-1">noun</i>
        </p>
        <SayWord />
      </div>
      <p className="mt-1.5">A wandering on foot; an idle and leisurely walk; a ramble.</p>
      <p className="mt-1 pb-1 text-right font-sans text-xs text-muted">
        Webster&apos;s Dictionary, 1913. Voice:{" "}
        <a href="https://commons.wikimedia.org/wiki/File:En-us-stroll.ogg" target="_blank" rel="noreferrer" className="underline">
          Dvortygirl
        </a>
        ,{" "}
        <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer" className="underline">
          CC BY-SA 3.0
        </a>
      </p>
    </div>
  );
}
