import type { AudioProcessorOptions, Track, TrackProcessor } from "livekit-client";
import { BASE_PATH } from "./base-path";

export type MicSettings = {
  /** Empty for the browser's own choice. */
  deviceId: string;
  /** Finds the threshold by itself. */
  auto: boolean;
  /** In decibels: quieter than this isn't sent. Used when `auto` is off. */
  threshold: number;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
};

export type MicLevel = { level: number; threshold: number; open: boolean };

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

/** What to ask the browser for. */
export const captureOptions = ({ deviceId, noiseSuppression, echoCancellation, autoGainControl }: MicSettings) => ({
  // Not "exact": if that microphone is gone, another one is better than none.
  deviceId: deviceId ? { ideal: deviceId } : undefined,
  noiseSuppression,
  echoCancellation,
  autoGainControl,
});

/** Adds the gate to a microphone track. It follows the settings by itself. */
export async function openGate(context: AudioContext, track: MediaStreamTrack, onLevel?: (level: MicLevel) => void) {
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
    gate.port.postMessage({ auto, threshold });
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

/** The gate in the form LiveKit wants. */
export class GateProcessor implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions> {
  name = "mic-gate";
  processedTrack?: MediaStreamTrack;
  private gate?: Awaited<ReturnType<typeof openGate>>;

  async init({ audioContext, track }: AudioProcessorOptions) {
    this.gate = await openGate(audioContext, track);
    this.processedTrack = this.gate.track;
  }

  async restart(options: AudioProcessorOptions) {
    await this.destroy();
    await this.init(options);
  }

  async destroy() {
    this.gate?.close();
    this.gate = undefined;
    this.processedTrack = undefined;
  }
}
