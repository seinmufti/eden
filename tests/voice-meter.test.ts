import { expect, it } from "vitest";
import { EVERY, SAMPLES, voiceMeter } from "../src/lib/voice-meter";

const RATE = 48_000;
const turn = 2 * Math.PI;

/** How much of the time someone would be shown as speaking, over five seconds of a sound this loud. */
function speaking(decibels: number, sound: (seconds: number) => number) {
  const all = Float32Array.from({ length: RATE * 5 }, (_, i) => sound(i / RATE));
  const loud = Math.sqrt(all.reduce((sum, sample) => sum + sample ** 2, 0) / all.length);
  const samples = all.map((sample) => (sample / loud) * 10 ** (decibels / 20));
  const hears = voiceMeter(RATE);
  let [on, listens] = [0, 0];
  for (let end = SAMPLES; end < samples.length; end += (EVERY * RATE) / 1000, listens++)
    if (hears(samples.subarray(end - SAMPLES, end), (end / RATE) * 1000)) on++;
  return on / listens;
}

let seed = 1;
const hiss = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
/** A vowel: many overtones of one pitch, said for 0.6 seconds of every second. */
const vowel = (pitch: number) => (t: number) => {
  let sum = 0;
  for (let n = 1; n * pitch < 3000; n++) sum += Math.sin(turn * n * pitch * t) / (1 + ((n * pitch - 500) / 300) ** 2);
  return t % 1 < 0.6 ? sum * Math.sin((Math.PI * (t % 1)) / 0.6) : 0;
};

it("shows voices as speaking, also quiet ones", () => {
  for (const pitch of [100, 130, 210, 280])
    for (const decibels of [-20, -34]) expect(speaking(decibels, vowel(pitch)), `${pitch} Hz at ${decibels}`).toBeGreaterThan(0.5);
});

it("doesn't show silence or noise as speaking, however loud", () => {
  let rumble = 0;
  let breath = 0;
  const noises = {
    silence: () => 1e-9,
    hiss,
    rumble: () => (rumble = rumble * 0.98 + hiss() * 0.2),
    breathing: (t: number) => (breath += (hiss() - breath) * 0.15) * Math.max(0, Math.sin(turn * 0.4 * t)),
    typing: (t: number) => Math.exp((t % 0.17) * -250) * (hiss() + Math.sin(turn * 1900 * t)),
    bumps: (t: number) => Math.exp((t % 1.3) * -18) * Math.sin(turn * 90 * (t % 1.3)),
    hum: (t: number) => Math.sin(turn * 100 * t),
  };
  for (const [name, noise] of Object.entries(noises)) expect(speaking(name === "silence" ? -90 : -25, noise), name).toBe(0);
});
