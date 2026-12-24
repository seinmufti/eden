"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  captureOptions, changeMic, DEFAULT_MIC, LOUDEST, micSettings, onMicChange, openGate, QUIETEST, type MicLevel,
} from "@/lib/mic";

const SWITCHES = [
  ["noiseSuppression", "Noise suppression", "Removes fans, typing and other background noise."],
  ["echoCancellation", "Echo cancellation", "Stops others hearing themselves through your speakers."],
  ["autoGainControl", "Automatic volume", "Keeps your voice at an even loudness."],
] as const;

const percent = (decibels: number) =>
  Math.min(100, Math.max(0, ((decibels - QUIETEST) / (LOUDEST - QUIETEST)) * 100));

function Switch({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-sm text-mist">{hint}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-edge transition-colors before:absolute before:top-1 before:left-1 before:size-5 before:rounded-full before:bg-petal before:transition-transform checked:bg-bloom checked:before:translate-x-5 checked:before:bg-soil"
      />
    </label>
  );
}

/** Changes apply at once, also in the middle of a call. Mount it to open it. */
export function MicSettings({ onClose }: { onClose: () => void }) {
  const settings = useSyncExternalStore(onMicChange, micSettings, () => DEFAULT_MIC);
  const dialog = useRef<HTMLDialogElement>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [meter, setMeter] = useState<MicLevel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { deviceId, noiseSuppression, echoCancellation, autoGainControl } = settings;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  // Listens to the microphone for the level bar. Nothing here is sent anywhere.
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let gate: Awaited<ReturnType<typeof openGate>> | undefined;
    const context = new AudioContext();
    void (async () => {
      try {
        const audio = captureOptions({ ...micSettings(), deviceId, noiseSuppression, echoCancellation, autoGainControl });
        stream = await navigator.mediaDevices.getUserMedia({ audio });
        if (stopped) return;
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput"));
        await context.resume();
        gate = await openGate(context, stream.getAudioTracks()[0], (level) => !stopped && setMeter(level));
        if (stopped) gate.close();
        else setError(null);
      } catch {
        if (!stopped) setError("We couldn't use your microphone. Allow it in the address bar and check it's plugged in.");
      } finally {
        if (stopped) stream?.getTracks().forEach((track) => track.stop());
      }
    })();
    return () => {
      stopped = true;
      gate?.close();
      stream?.getTracks().forEach((track) => track.stop());
      void context.close();
    };
  }, [deviceId, noiseSuppression, echoCancellation, autoGainControl]);

  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === dialog.current && onClose()}
      aria-labelledby="mic-title"
      className="m-auto max-h-[calc(100svh-2rem)] w-[min(30rem,calc(100svw-2rem))] rounded-[2rem] bg-bed text-petal backdrop:bg-black/60"
    >
      <div className="flex flex-col gap-6 p-6">
        <h2 id="mic-title" className="font-display text-2xl font-bold">
          Mic settings
        </h2>
        {error && (
          <p role="alert" className="text-alert">
            {error}
          </p>
        )}
        <label className="flex flex-col gap-2">
          <span className="font-medium">Microphone</span>
          <select
            value={devices.some((device) => device.deviceId === deviceId) ? deviceId : ""}
            onChange={(event) => changeMic({ deviceId: event.target.value })}
            className="h-12 w-full rounded-full border border-edge bg-soil px-4"
          >
            <option value="">Browser default</option>
            {devices
              .filter((device) => device.deviceId && device.deviceId !== "default")
              .map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label || "Microphone"}
                </option>
              ))}
          </select>
        </label>

        <div className="flex flex-col gap-4">
          <Switch
            label="Automatic sensitivity"
            hint="Works out what is your voice and what is background noise."
            on={settings.auto}
            onChange={(auto) => changeMic({ auto })}
          />
          <div className="flex flex-col gap-2">
            <div className="relative h-4 overflow-hidden rounded-full bg-soil" aria-hidden="true">
              <div
                className={`h-full rounded-full ${meter?.open ? "bg-[#c0e85a]" : "bg-edge"}`}
                style={{ width: `${percent(meter?.level ?? QUIETEST)}%` }}
              />
              <div
                className="absolute inset-y-0 w-1 bg-petal"
                style={{ left: `calc(${percent(settings.auto ? (meter?.threshold ?? -58) : settings.threshold)}% - 2px)` }}
              />
            </div>
            {!settings.auto && (
              <input
                type="range"
                aria-label="Sensitivity"
                aria-valuetext={`${settings.threshold} decibels`}
                min={QUIETEST}
                max={LOUDEST}
                value={settings.threshold}
                onChange={(event) => changeMic({ threshold: event.target.valueAsNumber })}
                className="h-8 w-full accent-bloom"
              />
            )}
            <p role="status" className="text-sm text-mist">
              {meter?.open ? "Others would hear this." : "Say something. Sound past the line gets sent."}
            </p>
          </div>
        </div>

        {SWITCHES.map(([name, label, hint]) => (
          <Switch key={name} label={label} hint={hint} on={settings[name]} onChange={(on) => changeMic({ [name]: on })} />
        ))}
        <button onClick={onClose} className="h-12 rounded-full bg-bloom px-5 font-bold text-soil hover:bg-bloom-bright">
          Done
        </button>
      </div>
    </dialog>
  );
}
