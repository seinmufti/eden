"use client";

import { useRef, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { SpeakerIcon } from "./icons";

/** Plays a person saying "stroll", like the button in online dictionaries. */
export function SayWord() {
  const audio = useRef<HTMLAudioElement>(null);
  const [talking, setTalking] = useState(false);

  function say() {
    audio.current!.currentTime = 0;
    audio.current!.play().catch(() => setTalking(false));
  }

  return (
    <>
      <audio
        ref={audio}
        src={`${BASE_PATH}/stroll.mp3`}
        preload="auto"
        onPlay={() => setTalking(true)}
        onEnded={() => setTalking(false)}
      />
      <button
        type="button"
        onClick={say}
        aria-label="Hear how to say stroll"
        title="Listen"
        className={`flex size-9 shrink-0 items-center justify-center rounded-full bg-night text-white transition-[background,scale] hover:bg-night-soft ${talking ? "scale-110" : ""}`}
      >
        <SpeakerIcon className={`size-4.5 ${talking ? "text-mint" : ""}`} />
      </button>
    </>
  );
}
