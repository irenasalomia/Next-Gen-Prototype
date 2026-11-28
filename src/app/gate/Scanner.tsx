"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

type Outcome = {
  result: "valid" | "already_used" | "wrong_event" | "invalid" | "expired" | "void" | "transfer_pending" | "listed" | "unknown" | "error";
  holderName?: string;
  ticketType?: string;
  eventName?: string;
  usedAt?: string;
  message?: string;
};

const LOOK: Record<Outcome["result"], { label: string; tone: "ok" | "warn" | "bad" }> = {
  valid: { label: "VALID: let them in", tone: "ok" },
  already_used: { label: "ALREADY USED", tone: "bad" },
  wrong_event: { label: "WRONG EVENT", tone: "warn" },
  invalid: { label: "NOT A VALID TICKET", tone: "bad" },
  expired: { label: "OLD CODE: ask them to open the live ticket", tone: "bad" },
  void: { label: "REPLACED: OLD CODE", tone: "bad" },
  transfer_pending: { label: "BEING TRANSFERRED", tone: "warn" },
  listed: { label: "LISTED FOR RESALE", tone: "warn" },
  unknown: { label: "TICKET NOT FOUND", tone: "bad" },
  error: { label: "CHECK FAILED: try again", tone: "warn" },
};

export default function Scanner({ events }: { events: { id: string; name: string }[] }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const busy = useRef(false);
  const lastCode = useRef<{ code: string; at: number } | null>(null);

  const [eventId, setEventId] = useState(events[0]?.id ?? "");
  const [camera, setCamera] = useState<"off" | "starting" | "on" | "denied">("off");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [manual, setManual] = useState("");
  const [count, setCount] = useState(0);

  const check = useCallback(
    async (code: string) => {
      if (busy.current) return;
      // Ignore the same code held in front of the camera for a few seconds.
      const now = Date.now();
      if (lastCode.current && lastCode.current.code === code && now - lastCode.current.at < 3000) return;
      lastCode.current = { code, at: now };
      busy.current = true;
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, eventId }),
        });
        if (res.status === 401) {
          window.location.href = "/gate/login";
          return;
        }
        const data = await res.json();
        const o: Outcome = res.ok ? data : { result: "error", message: data.error };
        setOutcome(o);
        if (o.result === "valid") setCount((c) => c + 1);
        navigator.vibrate?.(o.result === "valid" ? 80 : [200, 100, 200]);
      } catch {
        setOutcome({ result: "error" });
      } finally {
        busy.current = false;
      }
    },
    [eventId],
  );

  // Camera loop: grab a frame ~5 times a second and look for a QR code.
  useEffect(() => {
    if (camera !== "on") return;
    let timer: ReturnType<typeof setInterval>;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    timer = setInterval(() => {
      if (video.readyState < 2 || busy.current) return;
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      const found = jsQR(img.data, w, h, { inversionAttempts: "dontInvert" });
      if (found?.data) check(found.data);
    }, 200);
    return () => clearInterval(timer);
  }, [camera, check]);

  // Stop the camera when leaving the page.
  useEffect(() => () => {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
  }, []);

  async function startCamera() {
    setCamera("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      setCamera("on");
    } catch {
      setCamera("denied");
    }
  }

  const look = outcome ? LOOK[outcome.result] : null;

  return (
    <>
      {events.length > 1 && (
        <div className="card">
          <label className="field" htmlFor="event">Scanning for</label>
          <select id="event" className="input" value={eventId} onChange={(e) => setEventId(e.target.value)}>
            {events.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </div>
      )}

      <div className="card">
        <video ref={videoRef} playsInline muted className="scanner-video" hidden={camera !== "on"} />
        <canvas ref={canvasRef} hidden />
        {camera !== "on" && (
          <button type="button" className="btn block" onClick={startCamera} disabled={camera === "starting"}>
            {camera === "starting" ? "Starting camera…" : "Start camera"}
          </button>
        )}
        {camera === "denied" && (
          <p className="error">No camera access. Allow the camera in your browser settings, or type the code below.</p>
        )}
      </div>

      {look && (
        <div className={`card scan-result ${look.tone}`} role="status" aria-live="assertive">
          <div className="label">{look.label}</div>
          {outcome?.holderName && <div className="name">{outcome.holderName}</div>}
          {outcome?.ticketType && <div>{outcome.ticketType}</div>}
          {outcome?.result === "wrong_event" && outcome.eventName && <div>This ticket is for {outcome.eventName}</div>}
          {outcome?.usedAt && (
            <div>Scanned at {new Date(outcome.usedAt).toLocaleTimeString("en-GB", { timeZone: "Europe/Bucharest" })}</div>
          )}
          {outcome?.message && <div>{outcome.message}</div>}
        </div>
      )}

      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) {
            lastCode.current = null; // allow re-checking a typed code
            check(manual.trim());
          }
        }}
      >
        <label className="field" htmlFor="manual">Or paste a ticket code</label>
        <input id="manual" className="input" value={manual} onChange={(e) => setManual(e.target.value)} autoComplete="off" />
        <button type="submit" className="btn block" style={{ marginTop: 12 }}>Check ticket</button>
      </form>

      <p className="muted">Let in on this device: {count}</p>
    </>
  );
}
