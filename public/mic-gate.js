// Runs on the browser's audio thread: lets the microphone through only while
// it is louder than a threshold. Works in background tabs, where timers don't.
const LOOKAHEAD = 0.02; // Delays the sound a little so the start of a word isn't cut.
const HOLD = 0.35; // Stays open between words.
const OPEN = 0.005;
const CLOSE = 0.12;

class MicGate extends AudioWorkletProcessor {
  constructor() {
    super();
    this.auto = true;
    this.threshold = -50;
    this.floor = -65; // The room's background noise, learned while listening.
    this.power = 0;
    this.gain = 0;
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

    // The floor drops quickly in a pause and creeps up while it is loud.
    this.floor += level < this.floor ? (level - this.floor) * Math.min(1, seconds / 0.2) : 2 * seconds;
    const threshold = this.auto ? Math.min(-30, Math.max(-58, this.floor + 12)) : this.threshold;

    this.quietFor = level > threshold ? 0 : this.quietFor + seconds;
    const open = this.quietFor < HOLD;
    const step = open ? 1 / (OPEN * sampleRate) : -1 / (CLOSE * sampleRate);
    for (let i = 0; i < output.length; i++) {
      this.gain = Math.min(1, Math.max(0, this.gain + step));
      output[i] = this.delay[this.at] * this.gain;
      this.delay[this.at] = input ? input[i] : 0;
      this.at = (this.at + 1) % this.delay.length;
    }

    this.loudest = Math.max(this.loudest, level);
    if (++this.blocks % 16 === 0) {
      this.port.postMessage({ level: this.loudest, threshold, open });
      this.loudest = -100;
    }
    return true;
  }
}

registerProcessor("mic-gate", MicGate);
