import type { Participant, Room } from "livekit-client";

const EVERY = 60; // Milliseconds.
const QUIET = -48; // Decibels. Never counts as talking below this.
const ABOVE_NOISE = 10; // How far a voice has to rise above the person's background.
const HOLD = 250; // Stays on between syllables.

type Meter = { track: MediaStreamTrack; source: MediaStreamAudioSourceNode; analyser: AnalyserNode; floor: number; loud: number; until: number };

const trackOf = (participant: Participant) =>
  participant.isMicrophoneEnabled
    ? [...participant.audioTrackPublications.values()][0]?.audioTrack?.mediaStreamTrack
    : undefined;

/**
 * Tells who is talking right now, from the sound itself. LiveKit's own answer
 * comes from the server, late, and counts any noise.
 */
export function watchTalking(room: Room, onChange: () => void) {
  const context = new AudioContext();
  const samples = new Float32Array(2048);
  const meters = new Map<string, Meter>();
  let talking = new Set<string>();

  const drop = (id: string) => {
    meters.get(id)?.source.disconnect();
    meters.delete(id);
  };

  function hears(id: string, track: MediaStreamTrack) {
    let meter = meters.get(id);
    if (meter?.track !== track) {
      drop(id);
      const analyser = context.createAnalyser();
      analyser.fftSize = samples.length;
      const source = context.createMediaStreamSource(new MediaStream([track]));
      source.connect(analyser);
      meter = { track, source, analyser, floor: -60, loud: 0, until: 0 };
      meters.set(id, meter);
    }
    meter.analyser.getFloatTimeDomainData(samples);
    let power = 0;
    for (const sample of samples) power += sample * sample;
    const level = Math.max(-90, 10 * Math.log10(power / samples.length + 1e-10));
    // The background: drops quickly in a pause and creeps up while it is loud.
    meter.floor += level < meter.floor ? (level - meter.floor) * 0.3 : 0.12;
    meter.loud = level > Math.max(QUIET, meter.floor + ABOVE_NOISE) ? meter.loud + 1 : 0;
    if (meter.loud >= 2) meter.until = performance.now() + HOLD; // One alone is a click.
    return performance.now() < meter.until;
  }

  const timer = setInterval(() => {
    if (context.state !== "running") return void context.resume().catch(() => {});
    const now = new Set<string>();
    const present = new Set<string>();
    for (const participant of [room.localParticipant, ...room.remoteParticipants.values()]) {
      const track = trackOf(participant);
      if (!track) continue;
      present.add(participant.identity);
      if (hears(participant.identity, track)) now.add(participant.identity);
    }
    for (const id of meters.keys()) if (!present.has(id)) drop(id);
    const changed = now.size !== talking.size || [...now].some((id) => !talking.has(id));
    talking = now;
    if (changed) onChange();
  }, EVERY);

  return {
    has: (id: string) => talking.has(id),
    stop() {
      clearInterval(timer);
      for (const id of [...meters.keys()]) drop(id);
      void context.close();
    },
  };
}
