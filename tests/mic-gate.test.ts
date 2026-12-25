import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const RATE = 48_000;
type Gate = { process(i: Float32Array[][], o: Float32Array[][]): boolean; port: { onmessage(e: { data: object }): void } };

/** Runs the real audio-thread file outside a browser. */
function gate(settings: object) {
  let Made!: new () => Gate;
  class Base {
    port = { onmessage() {}, postMessage() {} };
  }
  new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", readFileSync("public/mic-gate.js", "utf8"))(
    Base, (_: string, made: new () => Gate) => (Made = made), RATE,
  );
  const made = new Made();
  made.port.onmessage({ data: settings });
  /** Plays a tone and returns how loud the last tenth of a second came out, compared to going in. */
  return (decibels: number, seconds: number) => {
    const loud = 10 ** (decibels / 20) * Math.SQRT2;
    let peak = 0;
    const blocks = Math.round((seconds * RATE) / 128);
    for (let b = 0; b < blocks; b++) {
      const input = Float32Array.from({ length: 128 }, (_, i) => loud * Math.sin((b * 128 + i) * 0.13));
      const output = new Float32Array(128);
      made.process([[input]], [[output]]);
      if (b > blocks - 38) peak = Math.max(peak, ...output);
    }
    return peak / loud;
  };
}

it("sends only what is louder than a chosen threshold, and holds between words", () => {
  const play = gate({ threshold: -40 });
  expect(play(-50, 1)).toBe(0);
  expect(play(-25, 0.5)).toBeGreaterThan(0.95);
  expect(play(-60, 0.2)).toBeGreaterThan(0.9);
  expect(play(-60, 1)).toBe(0);
});

it("brings quiet and loud voices to the same volume, without clipping", () => {
  const quiet = gate({ threshold: -1000, even: true });
  const loud = gate({ threshold: -1000, even: true });
  const volume = (play: typeof quiet, decibels: number) => decibels + 20 * Math.log10(play(decibels, 6));
  expect(volume(quiet, -36)).toBeCloseTo(-20, 0);
  expect(volume(loud, -12)).toBeCloseTo(-20, 0);
  expect(quiet(-4, 0.2) * 10 ** (-4 / 20) * Math.SQRT2).toBeLessThan(0.99); // A sudden shout.
});
