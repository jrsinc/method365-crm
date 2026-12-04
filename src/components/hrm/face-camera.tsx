"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "../ui";

type FaceApi = typeof import("@vladmandic/face-api");
let loading: Promise<FaceApi> | null = null;

/** Loads face detection in the browser once (about 7 MB the first time, then cached). */
function loadFaceApi(): Promise<FaceApi> {
  loading ??= (async () => {
    const faceapi = await import("@vladmandic/face-api");
    await (faceapi.tf as unknown as { ready?: () => Promise<void> }).ready?.();
    const url = "/api/hrm/face-models";
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(url),
      faceapi.nets.faceLandmark68Net.loadFromUri(url),
      faceapi.nets.faceRecognitionNet.loadFromUri(url),
    ]);
    return faceapi;
  })().catch((e) => { loading = null; throw e; });
  return loading;
}

export type FaceShot = { descriptor: number[]; photo: string };

/** A small JPEG of the video frame for the audit trail (about 320 px wide). */
function snapshot(video: HTMLVideoElement) {
  const w = 320, h = Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * w) || 240;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d")!.drawImage(video, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.72);
}

/**
 * Camera panel that finds one face and returns its 128-number descriptor (and a snapshot).
 * `samples` > 1 takes several shots a moment apart (Face ID enrolment).
 */
export function FaceCamera({ samples = 1, onDone, onCancel, title }: {
  samples?: number; title: string; onDone: (shots: FaceShot[]) => void; onCancel: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("Starting the camera…");
  const [count, setCount] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
        if (stop) return;
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        setMsg("Loading face check…");
        const faceapi = await loadFaceApi();
        const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 });
        const shots: FaceShot[] = [];
        let misses = 0;
        setMsg("Look at the camera");
        while (!stop && shots.length < samples) {
          const r = await faceapi.detectSingleFace(v, opts).withFaceLandmarks().withFaceDescriptor();
          if (stop) return;
          if (r && r.detection.score >= 0.6) {
            shots.push({ descriptor: Array.from(r.descriptor), photo: snapshot(v) });
            setCount(shots.length);
            setMsg(samples > 1 ? `Sample ${shots.length} of ${samples}${shots.length < samples ? ": turn your head slightly" : ""}` : "Face found");
            await new Promise((res) => setTimeout(res, samples > 1 ? 900 : 0));
          } else {
            misses++;
            setMsg(misses > 25 ? "No face found yet: face the camera in good light, nothing covering your face" : "Look at the camera");
            await new Promise((res) => setTimeout(res, 150));
          }
        }
        if (!stop) onDone(shots);
      } catch (e) {
        setFailed(true);
        const name = e instanceof Error ? e.name : "";
        setMsg(name === "NotAllowedError" ? "Camera access is blocked. Allow the camera for this site and try again."
          : name === "NotFoundError" ? "No camera was found on this device."
          : "The face check couldn't start. Check your connection and try again.");
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-3">
      <p className="font-semibold">{title}</p>
      <div className="relative overflow-hidden rounded-lg bg-black">
        <video ref={video} playsInline muted className="aspect-[4/3] w-full -scale-x-100 object-cover" />
        <div className="pointer-events-none absolute inset-[18%] rounded-[50%] border-2 border-white/60" />
      </div>
      <p className={failed ? "text-sm text-danger" : "text-sm text-ink-2"} role="status">{msg}</p>
      {samples > 1 && <div className="h-1.5 overflow-hidden rounded bg-surface-2"><div className="h-full bg-accent transition-all" style={{ width: `${(count / samples) * 100}%` }} /></div>}
      <Button type="button" onClick={onCancel}>Cancel</Button>
    </div>
  );
}
