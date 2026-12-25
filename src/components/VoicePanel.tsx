"use client";

import type { LocalAudioTrack, Room } from "livekit-client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { callOptions, loadKrisp, MicProcessor, micSettings, onMicChange } from "@/lib/mic";
import { watchTalking } from "@/lib/talking";
import type { Person } from "@/lib/types";
import { Face } from "./Faces";
import { GearIcon, HangUpIcon, MicIcon } from "./icons";
import { MicSettings } from "./MicSettings";
import { VoiceStage, type Speaker } from "./VoiceStage";

type State = "off" | "connecting" | "on" | "reconnecting";

const micProblem = (error: unknown) =>
  error instanceof DOMException && error.name === "NotAllowedError"
    ? "Your browser is blocking the microphone. Allow it in the address bar, then try again."
    : "We couldn't use your microphone. Check that it's plugged in and not in use.";

const ownTrack = (room: Room | null) =>
  [...(room?.localParticipant.audioTrackPublications.values() ?? [])][0]?.audioTrack as LocalAudioTrack | undefined;

/** Changes when the microphone has to be recorded or cleaned another way. */
const captureKey = () => {
  const { threshold, ...rest } = micSettings();
  void threshold; // The gate follows this one by itself.
  return JSON.stringify(rest);
};

/**
 * Voice for one room, which connects by itself with the microphone on.
 * A topic room shows its `people` large; a match is `direct`.
 */
export function VoicePanel({
  roomId,
  me,
  direct,
  ready,
  hidden,
  people,
  onPerson,
}: {
  roomId: string;
  me: string;
  direct: boolean;
  /** False until Stroll has let us into the room and we know who we blocked. */
  ready: boolean;
  hidden: ReadonlySet<string>;
  /** Everyone in a topic room, in voice or not. Left out for a match. */
  people?: Person[];
  onPerson: (person: Person) => void;
}) {
  const router = useRouter();
  const [state, setState] = useState<State>("off");
  const [speakers, setSpeakers] = useState<Speaker[]>([]);
  const [micOn, setMicOn] = useState(false);
  const [settingUp, setSettingUp] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = useRef<Room | null>(null);
  const talking = useRef<ReturnType<typeof watchTalking> | null>(null);
  const attempt = useRef(0);
  const joined = useRef(false);
  const audio = useRef<HTMLDivElement>(null);
  const hiddenNow = useRef(hidden);
  const listeners = useRef("everyone"); // Who LiveKit was last told may hear us.

  /** LiveKit doesn't send our voice to people we blocked. */
  const limitListeners = useCallback((live: Room | null) => {
    if (!live) return;
    const allowed = [...live.remoteParticipants.keys()].filter((id) => !hiddenNow.current.has(id));
    const key = hiddenNow.current.size ? JSON.stringify(allowed.sort()) : "everyone";
    if (listeners.current === key) return;
    listeners.current = key;
    live.localParticipant.setTrackSubscriptionPermissions(
      hiddenNow.current.size === 0,
      allowed.map((participantIdentity) => ({ participantIdentity, allowAll: true })),
    );
  }, []);

  const applyHidden = useCallback(() => {
    for (const participant of room.current?.remoteParticipants.values() ?? []) {
      participant.setVolume(hiddenNow.current.has(participant.identity) ? 0 : 1);
    }
    limitListeners(room.current);
  }, [limitListeners]);

  useEffect(() => {
    hiddenNow.current = hidden;
    applyHidden();
  }, [hidden, applyHidden]);

  const leave = useCallback(() => {
    attempt.current++;
    void room.current?.disconnect();
    room.current = null;
    talking.current?.stop();
    talking.current = null;
    audio.current?.replaceChildren();
    setState("off");
    setSpeakers([]);
    setMicOn(false);
    setNeedsTap(false);
  }, []);

  function hangUp() {
    leave();
    router.push("/"); // Leaves the room too.
  }

  const setMic = useCallback(async (on: boolean) => {
    setError(null);
    try {
      const live = room.current;
      if (!live) return;
      await live.localParticipant.setMicrophoneEnabled(on, on ? await callOptions() : undefined);
      const track = ownTrack(live);
      if (on && track && !track.getProcessor()) {
        const recover = async () => track.restartTrack(await callOptions());
        // Without the clean-up you are still heard, just with more background noise.
        await track
          .setProcessor(new MicProcessor(() => setTimeout(() => recover().catch((cause) => setError(micProblem(cause))))))
          .catch((cause) => console.error("Mic clean-up failed:", cause));
      }
    } catch (cause) {
      setError(micProblem(cause));
    }
  }, []);

  // Another microphone or other clean-up needs a new recording, one change at a time.
  useEffect(() => {
    let used = captureKey();
    let last: Promise<unknown> = Promise.resolve();
    return onMicChange(() => {
      const wanted = captureKey();
      if (wanted === used) return;
      used = wanted;
      last = last
        .then(async () => {
          if (wanted === used) await ownTrack(room.current)?.restartTrack(await callOptions());
        })
        .catch((cause) => setError(micProblem(cause)));
    });
  }, []);

  const join = useCallback(
    async (withMic: boolean) => {
      const mine = ++attempt.current;
      const stale = () => attempt.current !== mine;
      setError(null);
      setState("connecting");
      let next: Room | null = null;
      try {
        const [{ AudioPresets, Room, RoomEvent, Track, setLogLevel }, response] = await Promise.all([
          import("livekit-client"),
          fetch(`${BASE_PATH}/api/voice-token`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ room: roomId }),
          }),
        ]);
        if (stale()) return;
        const pass = await response.json();
        if (stale()) return;
        if (!response.ok) {
          setState("off");
          setError(pass.error);
          return;
        }

        setLogLevel("warn");
        void loadKrisp(); // Ready by the time the microphone goes on.
        // Studio-like: full-range sound, sent all the time so the start of a word is never clipped.
        const live = new Room({ publishDefaults: { audioPreset: AudioPresets.musicHighQuality, dtx: false, red: true } });
        next = live;
        const refresh = () => {
          if (stale()) return;
          applyHidden();
          setMicOn(live.localParticipant.isMicrophoneEnabled);
          setNeedsTap(!live.canPlaybackAudio);
          setSpeakers(
            [live.localParticipant, ...live.remoteParticipants.values()].map((participant) => ({
              id: participant.identity,
              nickname: participant.name || "Someone",
              muted: !participant.isMicrophoneEnabled,
              speaking: talking.current?.has(participant.identity) ?? false,
            })),
          );
        };
        live
          .on(RoomEvent.TrackSubscribed, (track) => {
            if (!stale() && track.kind === Track.Kind.Audio) audio.current?.append(track.attach());
            refresh();
          })
          .on(RoomEvent.TrackUnsubscribed, (track) => {
            for (const element of track.detach()) element.remove();
            // After a block, LiveKit has already let go of the ones it took away.
            for (const element of audio.current?.querySelectorAll("audio") ?? []) if (!element.srcObject) element.remove();
            refresh();
          })
          .on(RoomEvent.ParticipantConnected, refresh)
          .on(RoomEvent.ParticipantDisconnected, refresh)
          .on(RoomEvent.TrackMuted, refresh)
          .on(RoomEvent.TrackUnmuted, refresh)
          .on(RoomEvent.LocalTrackPublished, refresh)
          .on(RoomEvent.LocalTrackUnpublished, refresh)
          .on(RoomEvent.AudioPlaybackStatusChanged, refresh)
          .on(RoomEvent.Reconnecting, () => !stale() && setState("reconnecting"))
          .on(RoomEvent.Reconnected, () => !stale() && setState("on"))
          .on(RoomEvent.Disconnected, () => {
            if (stale()) return; // We left on purpose.
            leave();
            setError("Voice disconnected.");
          });

        await live.connect(pass.url, pass.token);
        if (stale()) return void live.disconnect();
        room.current = live;
        listeners.current = "everyone"; // How every connection starts.
        talking.current = watchTalking(live, refresh);
        setState("on");
        refresh();
        if (withMic) await setMic(true);
      } catch (cause) {
        console.error("Voice failed:", cause);
        void next?.disconnect();
        if (stale()) return;
        leave();
        setError("Voice didn't connect. Try again in a moment.");
      }
    },
    [roomId, applyHidden, leave, setMic],
  );

  useEffect(() => {
    // Deferred so a mount that is undone straight away never connects.
    // Only once, so losing the connection for a moment doesn't undo hanging up.
    if (joined.current || !(direct || ready)) return;
    const timer = setTimeout(() => {
      joined.current = true;
      void join(true);
    });
    return () => clearTimeout(timer);
  }, [direct, ready, join]);

  useEffect(
    () => () => {
      joined.current = false;
      leave();
    },
    [leave],
  );

  const button = people ? "h-10 rounded-full px-3 text-sm font-bold sm:h-12 sm:px-5 lg:px-7 lg:text-base short:sm:h-9 short:sm:px-3 short:sm:text-sm" : "h-9 rounded-lg px-4 text-sm font-semibold";
  const strong = `${button} ${people ? "bg-mint text-ink hover:bg-white" : "bg-night text-white hover:bg-night-soft"}`;

  const round = `flex shrink-0 items-center justify-center rounded-full ${people ? "size-11 sm:size-14 short:sm:size-10" : "size-10"}`;
  const plain = people ? "bg-white/12 text-white hover:bg-white/25" : "border border-line hover:bg-curb";
  const icon = people ? "size-5 sm:size-6 short:sm:size-5" : "size-5";

  const controls = (
    <>
      <div className={`flex flex-wrap items-center gap-2 ${people ? "justify-center max-sm:gap-1.5 lg:gap-3" : ""}`}>
        {state === "off" && (
          <button className={`${strong} disabled:opacity-60`} disabled={!ready} onClick={() => join(true)}>
            {direct ? "Reconnect voice" : "Join voice"}
          </button>
        )}
        {state === "connecting" && <p role="status">Connecting voice…</p>}
        {state === "reconnecting" && <p role="status">Reconnecting voice…</p>}
        {state === "on" && (
          <button
            aria-label={micOn ? "Mute" : "Turn on mic"}
            title={micOn ? "Mute" : "Turn on mic"}
            onClick={() => setMic(!micOn)}
            className={`${round} ${micOn ? "bg-mint text-ink hover:brightness-95" : plain}`}
          >
            <MicIcon off={!micOn} className={icon} />
          </button>
        )}
        {state !== "off" && !direct && (
          <button aria-label="Hang up" title="Hang up" onClick={hangUp} className={`${round} order-last bg-[#d62f49] text-white hover:bg-[#b8203f]`}>
            <HangUpIcon className={icon} />
          </button>
        )}
        <button aria-label="Mic settings" title="Mic settings" onClick={() => setSettingUp(true)} className={`${round} ${plain}`}>
          <GearIcon className={icon} />
        </button>
        {needsTap && (
          <button className={strong} onClick={() => room.current?.startAudio()}>
            Turn on sound
          </button>
        )}
      </div>
      {settingUp && <MicSettings onClose={() => setSettingUp(false)} />}
      {error && (
        <p role="alert" className={people ? "text-center text-pink" : "text-alert"}>
          {error}
        </p>
      )}
    </>
  );

  if (people) {
    return (
      <section aria-label="Voice" className="flex min-h-0 flex-1 flex-col bg-night text-white">
        <div ref={audio} hidden />
        <VoiceStage people={people} speakers={speakers.length ? speakers : null} me={me} hidden={hidden} onPerson={onPerson} />
        <div className="flex shrink-0 flex-col gap-2 px-3 pt-1 pb-3 sm:pt-3 short:sm:pt-1 sm:pb-[min(1.75rem,4svh)]">{controls}</div>
      </section>
    );
  }

  return (
    <section aria-label="Voice" className="flex flex-col gap-3">
      <div ref={audio} hidden />
      {controls}
      {speakers.length > 0 && (
        <ul className="flex flex-wrap gap-2 sm:flex-col">
          {speakers.map((speaker) => (
            <li key={speaker.id}>
              <button
                disabled={speaker.id === me}
                onClick={() => onPerson(speaker)}
                className={`flex max-w-full items-center gap-2 rounded-lg py-1 pr-3 pl-1 text-left text-sm enabled:hover:bg-curb ${
                  speaker.speaking && !hidden.has(speaker.id) ? "bg-curb" : ""
                }`}
              >
                <Face
                  name={speaker.nickname}
                  className={`size-7 ${
                    speaker.muted || hidden.has(speaker.id) ? "opacity-50" : ""
                  }`}
                />
                <span className="truncate font-medium">{speaker.id === me ? "You" : speaker.nickname}</span>
                <span className={`shrink-0 text-xs text-muted ${speaker.muted || speaker.speaking || hidden.has(speaker.id) ? "" : "opacity-0"}`}>
                  {hidden.has(speaker.id) ? "blocked" : speaker.muted ? "listening" : speaker.speaking ? "speaking" : "mic on"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
