// Runs on the browser's audio thread: lets the microphone through only while
// it is louder than a threshold. Works in background tabs, where timers don't.
const LOOKAHEAD = 0.02; // Delays the sound a little so the start of a word isn't cut.
const HOLD = 0.35; // Stays open between words.
const OPEN = 0.005;
const CLOSE = 0.12;
const TARGET = -20; // Where evening out brings speech, in decibels.
const MOST = 18;
const LEAST = -10;
const CEILING = 0.89;

class MicGate extends AudioWorkletProcessor {
  constructor() {
    super();
    this.threshold = -50;
    this.power = 0;
    this.gain = 0;
    this.even = false; // Brings quiet and loud voices to the same volume.
    this.speech = 0; // Average loudness while someone talks.
    this.boost = 0; // In decibels.
    this.limit = 1;
    this.quietFor = HOLD;
    this.blocks = 0;
    this.loudest = -100;
    this.delay = new Float32Array(Math.ceil(sampleRate * LOOKAHEAD));
    this.at = 0;
    this.port.onmessage = ({ data }) => Object.assign(this, data);
  }

  process([[input]], [[output]]) {
    const seconds = output.length / sampleRate;
    let sum = 0;
    if (input) for (const sample of input) sum += sample * sample;
    // Averaged over about 15 ms, so single clicks don't open it.
    this.power += (sum / output.length - this.power) * Math.min(1, seconds / 0.015);
    const level = Math.max(-100, 10 * Math.log10(this.power + 1e-10));

    this.quietFor = level > this.threshold ? 0 : this.quietFor + seconds;
    const open = this.quietFor < HOLD;
    const step = open ? 1 / (OPEN * sampleRate) : -1 / (CLOSE * sampleRate);
    const boost = this.even ? this.evenOut(level, seconds) : 1;
    for (let i = 0; i < output.length; i++) {
      this.gain = Math.min(1, Math.max(0, this.gain + step));
      // The newest sample is louder than the ceiling: turn down before the delayed sound gets there.
      const peak = input ? Math.abs(input[i]) * boost : 0;
      this.limit = peak * this.limit > CEILING ? CEILING / peak : Math.min(1, this.limit + 4 / sampleRate);
      const sound = this.delay[this.at] * this.gain * (this.even ? boost * this.limit : 1);
      output[i] = this.even ? Math.max(-0.98, Math.min(0.98, sound)) : sound;
      this.delay[this.at] = input ? input[i] : 0;
      this.at = (this.at + 1) % this.delay.length;
    }

    this.loudest = Math.max(this.loudest, level);
    if (++this.blocks % 16 === 0) {
      this.port.postMessage({ level: this.loudest, open });
      this.loudest = -100;
    }
    return true;
  }

  /** Follows the voice slowly, so it changes the volume and not the way someone sounds. */
  evenOut(level, seconds) {
    if (level > -50) {
      if (!this.speech) this.speech = 10 ** (level / 10);
      this.speech += (10 ** (level / 10) - this.speech) * Math.min(1, seconds / 1.5);
      const wanted = Math.min(MOST, Math.max(LEAST, TARGET - 10 * Math.log10(this.speech)));
      this.boost += Math.max(-20 * seconds, Math.min(10 * seconds, wanted - this.boost));
    }
    return 10 ** (this.boost / 20);
  }
}

registerProcessor("mic-gate", MicGate);
