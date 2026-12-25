const word = "font-bold";
const TORN =
  "polygon(0 3%, 4% 0, 9% 2.500%, 15% 0.500%, 22% 3%, 29% 1%, 37% 3.500%, 45% 0.500%, 52% 2.500%, 60% 0, 68% 3%, 75% 1%, 83% 3.500%, 91% 0.500%, 100% 2.500%, 99.300% 25%, 100% 50%, 99.200% 76%, 100% 98%, 94% 100%, 87% 97%, 79% 99.500%, 71% 97.500%, 63% 100%, 55% 97%, 46% 99.500%, 38% 97.500%, 30% 100%, 21% 97%, 13% 99.500%, 6% 97.500%, 0 100%, 0.700% 74%, 0 50%, 0.800% 26%)";

/** A scrap torn from a page of Webster's Dictionary of 1913, which is in the public domain. */
export function DictionaryEntry() {
  return (
    <div
      style={{ clipPath: TORN }}
      className="w-full max-w-[30rem] text-pretty -rotate-1 bg-[#f6f0e1] px-5 pt-2 pb-1 text-justify font-serif text-[0.8rem] leading-[1.4] text-ink hyphens-auto sm:text-sm sm:leading-[1.4] short:hidden"
    >
      <p aria-hidden="true" className="flex justify-between border-b border-ink/40 pb-0.5 text-xs font-bold tracking-wide">
        <span>STROKER</span>
        <span>STROMA</span>
      </p>
      <p aria-hidden="true" className="mt-1 pl-3 -indent-3 text-ink/45 max-sm:hidden [@media(max-height:700px)]:hidden">
        <b className={word}>Strok″er</b>, <i>n.</i> One who strokes; also, one who pretends to cure by stroking.
      </p>
      <p className="pl-3 -indent-3">
        <dfn className="bg-mint px-1 text-[1.2em] font-bold not-italic">Stroll</dfn> (strōl), <i>v. i.</i> To wander on foot; to
        ramble idly or leisurely; to rove.
      </p>
      <p className="pl-3 -indent-3">
        <b className={word}>Stroll</b>, <i>n.</i> A wandering on foot; an idle and leisurely walk; a ramble.
      </p>
      <p aria-hidden="true" className="pl-3 -indent-3 text-ink/45 [@media(max-height:700px)]:hidden">
        <b className={word}>Stroll″er</b>, <i>n.</i> One who strolls; a vagrant.
      </p>
      <p className="mt-1 pb-1 text-right font-sans text-xs text-muted">Webster&apos;s Dictionary, 1913</p>
    </div>
  );
}
