"use client";

import { useState, type CSSProperties } from "react";
import { Face, hash } from "./Faces";

const PEOPLE = 9;
const ON_PHONES = 4;

/** Random faces strolling past. Whoever leaves is replaced by someone new.
 * Everything about a person comes from the seed, so the server and browser agree. */
export function Passersby({ seed }: { seed: string }) {
  const [turns, setTurns] = useState<number[]>(() => Array(PEOPLE).fill(0));

  return (
    <div
      aria-hidden="true"
      className="@container-[size] relative h-[min(21rem,36svh)] shrink-0 overflow-hidden [--outside:#fff] max-sm:h-16"
    >
      {turns.map((turn, index) => {
        const name = `${seed}-${index}-${turn}`;
        const pick = (what: string) => (hash(`${what}${name}`) % 1000) / 1000;
        const left = pick("way") < 0.5;
        const size = 30 + pick("size") * 35;
        // Bigger ones are nearer, so they pass faster and in front.
        const seconds = 34 - size * 0.3 + pick("pace") * 8;
        // The first people are already on their way, spread out.
        const start = turn === 0 ? -((index + pick("start") * 0.7) / PEOPLE) * seconds : pick("start") * 4;
        const style: CSSProperties = {
          height: `${size}cqh`,
          width: `${size}cqh`,
          top: `${pick("lane") * (96 - size) + 2}cqh`,
          zIndex: Math.round(size),
          animationDuration: `${seconds}s`,
          animationDelay: `${start}s`,
          animationDirection: left ? "reverse" : "normal",
          // Where they stand if the visitor has turned animations off.
          left: `${(index / PEOPLE) * 100}%`,
        };
        return (
          <div
            key={`${index}-${turn}`}
            style={style}
            onAnimationEnd={(event) => {
              if (event.target !== event.currentTarget) return;
              setTurns((current) => current.map((value, i) => (i === index ? value + 1 : value)));
            }}
            className={`absolute animate-pass ${index >= ON_PHONES ? "max-sm:hidden" : ""}`}
          >
            <Face name={name} left={left} className="size-full animate-bob" />
          </div>
        );
      })}
    </div>
  );
}
