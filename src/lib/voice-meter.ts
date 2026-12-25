export const EVERY = 40; // Milliseconds between listens.
export const SAMPLES = 2048;

const QUIET = -48; // Decibels. Never counts as talking below this.
const ABOVE_NOISE = 10; // How far a voice has to rise above the person's background.
const RUMBLE = 250; // Hertz. Bumps and hum are below this; voices also reach above it.
const MOSTLY_RUMBLE = 15; // Decibels lost without the rumble, when there was little else.
const VOICED = 0.6; // How much the sound has to repeat itself, from 0 to 1.
const START = 2; // Listens with a voice in them before it counts.
const HOLD = 400; // Stays on between words, in milliseconds.

const loudness = (sound: Float32Array) => {
  let power = 0;
  for (const sample of sound) power += sample * sample;
  return Math.max(-90, 10 * Math.log10(power / sound.length + 1e-10));
};

/** The same sound at about 12,000 samples a second, which is plenty for a voice and much less work. */
function shrink(samples: Float32Array, step: number) {
  const sound = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < sound.length; i++) for (let j = 0; j < step; j++) sound[i] += samples[i * step + j] / step;
  return sound;
}

function withoutRumble(sound: Float32Array, rate: number) {
  const keep = Math.exp((-2 * Math.PI * RUMBLE) / rate);
  const result = new Float32Array(sound.length);
  let [in1, out1, in2, out2] = [sound[0], 0, 0, 0]; // Starting in the middle of a wave isn't a click.
  for (let i = 0; i < sound.length; i++) {
    out1 = keep * (out1 + sound[i] - in1);
    in1 = sound[i];
    out2 = keep * (out2 + out1 - in2);
    in2 = out1;
    result[i] = out2;
  }
  return result;
}

/**
 * How strongly a sound repeats at the pitch of a voice. Vowels repeat; breath,
 * typing and hiss don't, however loud they are.
 */
function voicing(sound: Float32Array, rate: number) {
  const slowest = Math.floor(rate / 75);
  // Short, because the pitch of a voice keeps moving.
  const length = Math.min(Math.round(rate * 0.02), sound.length - slowest);
  let best = 0;
  for (let lag = Math.floor(rate / 400); lag <= slowest; lag++) {
    let same = 0;
    let before = 0;
    let after = 0;
    for (let i = 0; i < length; i++) {
      same += sound[i] * sound[i + lag];
      before += sound[i] ** 2;
      after += sound[i + lag] ** 2;
    }
    best = Math.max(best, same / Math.sqrt(before * after + 1e-12));
  }
  return best;
}

/** Follows one person's sound. Call it every `EVERY` milliseconds with the latest samples. */
export function voiceMeter(sampleRate: number) {
  const step = Math.max(1, Math.round(sampleRate / 12_000));
  const rate = sampleRate / step;
  let floor = -60;
  let voiced = 0;
  let until = 0;
  return (samples: Float32Array, now: number) => {
    const sound = shrink(samples, step);
    const level = loudness(withoutRumble(sound, rate));
    // The background: drops quickly in a pause and creeps up while it is loud.
    floor += level < floor ? (level - floor) * 0.2 : 0.08;
    const voice =
      level > Math.max(QUIET, floor + ABOVE_NOISE) && loudness(sound) - level < MOSTLY_RUMBLE && voicing(sound, rate) > VOICED;
    voiced = voice ? voiced + 1 : 0;
    if (voiced >= START) until = now + HOLD;
    return now < until;
  };
}
