import type { AudioProcessorOptions, Room, Track, TrackProcessor } from "livekit-client";
import { BASE_PATH } from "./base-path";

export type MicSettings = {
  /** Empty for the browser's own choice. */
  deviceId: string;
  /** Sends everything. When off, only what is louder than `threshold`. */
  auto: boolean;
  /** In decibels: quieter than this isn't sent. Used when `auto` is off. */
  threshold: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
};

export type MicLevel = { level: number; open: boolean };

const KEY = "stroll_mic";
export const QUIETEST = -80;
export const LOUDEST = -10;
export const DEFAULT_MIC: MicSettings = {
  deviceId: "",
  auto: true,
  threshold: -50,
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};

let current: MicSettings | undefined;
const listeners = new Set<() => void>();

export function micSettings(): MicSettings {
  if (current) return current;
  current = DEFAULT_MIC;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    // Only known settings of the right type, in case an old version saved others.
    const known = Object.entries(DEFAULT_MIC).filter(([name, value]) => typeof saved[name] === typeof value);
    current = { ...DEFAULT_MIC, ...Object.fromEntries(known.map(([name]) => [name, saved[name]])) };
  } catch {
    // Storage is unavailable or damaged, so use the defaults.
  }
  return current;
}

export function changeMic(change: Partial<MicSettings>) {
  current = { ...micSettings(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Still applies until the page closes.
  }
  for (const listener of listeners) listener();
}

export function onMicChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

let krisp: Promise<typeof import("@livekit/krisp-noise-filter") | null> | undefined;
let krispBroke = false;

/** Krisp, the noise removal that comes with LiveKit Cloud. Null where it can't run. */
export async function loadKrisp() {
  krisp ??= import("@livekit/krisp-noise-filter")
    .then((loaded) => (loaded.isKrispNoiseFilterSupported() ? loaded : null))
    .catch((cause) => {
      console.error("Krisp didn't load:", cause);
      krisp = undefined; // Try again next time.
      return null;
    });
  return krispBroke ? null : krisp;
}

/** What to ask the browser for. Its own noise removal is off when Krisp does the job, as two in a row blur the voice. */
export const captureOptions = (settings: MicSettings, withKrisp = false) => ({
  // Not "exact": if that microphone is gone, another one is better than none.
  deviceId: settings.deviceId ? { ideal: settings.deviceId } : undefined,
  noiseSuppression: settings.noiseSuppression && !withKrisp,
  voiceIsolation: settings.noiseSuppression && !withKrisp,
  echoCancellation: settings.echoCancellation,
  autoGainControl: settings.autoGainControl,
  channelCount: 1,
  sampleRate: { ideal: 48_000 },
});

/** Asks for the microphone if needed, and fails if it can't be used. Nothing is recorded. */
export async function tryMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: captureOptions(micSettings()) });
  for (const track of stream.getTracks()) track.stop();
}

/** What to tell someone whose microphone didn't start. */
export const micProblem = (error: unknown) =>
  error instanceof DOMException && error.name === "NotAllowedError"
    ? "Your browser is blocking the microphone. Allow it in the address bar, then try again."
    : "We couldn't use your microphone. Check that it's plugged in and not in use.";

/** The same, once it is known whether Krisp can run here. */
export const callOptions = async () => captureOptions(micSettings(), Boolean(await loadKrisp()));

/**
 * Adds the gate to a microphone track. It follows the settings by itself. In a `call` it
 * lets everything through unless someone chose a threshold, and can even out the volume.
 */
export async function openGate(context: AudioContext, track: MediaStreamTrack, onLevel?: (level: MicLevel) => void, call?: { even: boolean }) {
  await context.audioWorklet.addModule(`${BASE_PATH}/mic-gate.js`);
  const source = context.createMediaStreamSource(new MediaStream([track]));
  const gate = new AudioWorkletNode(context, "mic-gate", {
    channelCount: 1,
    channelCountMode: "explicit",
    outputChannelCount: [1],
  });
  const destination = context.createMediaStreamDestination();
  source.connect(gate).connect(destination);
  const update = () => {
    const { auto, threshold } = micSettings();
    gate.port.postMessage({ threshold: !auto ? threshold : call ? -1000 : DEFAULT_MIC.threshold, even: call?.even ?? false });
  };
  update();
  const stopListening = onMicChange(update);
  gate.port.onmessage = ({ data }) => onLevel?.(data);
  return {
    track: destination.stream.getAudioTracks()[0],
    close() {
      stopListening();
      gate.port.onmessage = null;
      source.disconnect();
      gate.disconnect();
      destination.stream.getTracks().forEach((output) => output.stop());
    },
  };
}

/**
 * Plays the next few seconds of a microphone back once they're over, so someone can hear
 * how they sound. Afterwards and not at once, as speakers would feed back into it.
 */
export function echoLater(context: AudioContext, track: MediaStreamTrack, seconds: number) {
  const source = context.createMediaStreamSource(new MediaStream([track]));
  const taking = context.createGain();
  const delay = context.createDelay(seconds + 1);
  delay.delayTime.value = seconds;
  taking.gain.setValueAtTime(0, context.currentTime + seconds);
  source.connect(taking).connect(delay).connect(context.destination);
  return () => {
    source.disconnect();
    taking.disconnect();
    delay.disconnect();
  };
}

/** Cleans the microphone for a call: Krisp, then the gate if someone chose a threshold. */
export class MicProcessor implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  name = "stroll-mic";
  processedTrack?: MediaStreamTrack;
  private room?: Room;
  private krisp?: ReturnType<typeof import("@livekit/krisp-noise-filter").KrispNoiseFilter>;
  private gate?: Awaited<ReturnType<typeof openGate>>;

  /** `onBroken` is called when Krisp fails, so the browser's own noise removal can take over. */
  constructor(private onBroken: () => void) {}

  async init(options: AudioProcessorOptions) {
    const { auto, noiseSuppression, autoGainControl } = micSettings();
    let { track } = options;
    const loaded = noiseSuppression ? await loadKrisp() : null;
    if (loaded) {
      try {
        this.krisp = loaded.KrispNoiseFilter({ quality: "high" });
        await this.krisp.init(options);
        track = this.krisp.processedTrack ?? track;
      } catch (cause) {
        console.error("Krisp failed:", cause);
        await this.krisp?.destroy().catch(() => {});
        this.krisp = undefined;
        this.giveUp();
      }
    }
    // The browser holds its own automatic volume back while its noise removal is off.
    const even = Boolean(this.krisp) && autoGainControl;
    if (!auto || even) {
      this.gate = await openGate(options.audioContext, track, undefined, { even });
      track = this.gate.track;
    }
    this.processedTrack = track;
    if (this.room) void this.turnOn(this.room);
  }

  async onPublish(room: Room) {
    this.room = room;
    await this.turnOn(room);
  }

  /** Krisp only works once the track is in a room, and says so in its own time. */
  private async turnOn(room: Room) {
    const mine = this.krisp;
    if (!mine) return;
    try {
      await mine.onPublish(room);
      await mine.setEnabled(true);
      if (this.krisp === mine && !mine.isEnabled()) throw new Error("It stayed off");
    } catch (cause) {
      if (this.krisp !== mine) return; // Replaced or stopped meanwhile.
      console.error("Krisp didn't turn on:", cause);
      this.giveUp();
    }
  }

  private giveUp() {
    if (krispBroke) return;
    krispBroke = true;
    this.onBroken();
  }

  async restart(options: AudioProcessorOptions) {
    await this.destroy();
    await this.init(options);
  }

  async destroy() {
    this.gate?.close();
    this.gate = undefined;
    await this.krisp?.destroy();
    this.krisp = undefined;
    this.processedTrack = undefined;
  }
}
