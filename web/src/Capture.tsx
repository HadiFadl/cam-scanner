import { useEffect, useRef, useState } from "react";
import { valid, vision, type Corners } from "./vision";
import { supported } from "./scan";
import { encode } from "./export";

function frame(video: HTMLVideoElement, edge: number) {
  const c = document.createElement("canvas"),
    k = Math.min(1, edge / Math.max(video.videoWidth, video.videoHeight));
  c.width = Math.round(video.videoWidth * k);
  c.height = Math.round(video.videoHeight * k);
  c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height);
  return c;
}
function quality({ width: w, height: h, data }: ImageData) {
  let light = 0,
    sharp = 0,
    count = 0;
  for (let y = Math.floor(h * 0.25); y < h * 0.75; y++)
    for (let x = Math.floor(w * 0.25); x < w * 0.75; x++) {
      const i = (y * w + x) * 4 + 1;
      light += data[i];
      count++;
      if (
        Math.abs(data[i] - data[i - 4]) > 26 ||
        Math.abs(data[i] - data[i - w * 4]) > 26
      )
        sharp++;
    }
  if (light / count < 88) return "Improve lighting";
  if (light / count > 252) return "Check for glare";
  if (sharp / count < 0.004) return "Check focus or capture manually";
  return "";
}

export function Capture({
  finish,
  fallback,
}: {
  finish: (pages: File[]) => void;
  fallback: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [hint, say] = useState("Starting camera…"),
    [points, draw] = useState<Corners>([]),
    [ready, setReady] = useState(false);
  const [files, save] = useState<File[]>([]),
    [locked, lock] = useState(false);
  const active = useRef(false),
    snapping = useRef(false),
    armed = useRef(true),
    automatic = useRef(true);
  async function snap() {
    if (!active.current || snapping.current || !video.current?.videoWidth)
      return;
    snapping.current = true;
    lock(true);
    armed.current = false;
    try {
      const blob = await encode(frame(video.current, 3600), "image/jpeg");
      if (active.current) {
        save((old) => [
          ...old,
          new File([blob], "Scan-" + Date.now() + ".jpg", {
            type: "image/jpeg",
          }),
        ]);
        say("Captured. Position the next page.");
      }
    } catch {
      say("Capture failed. Try again.");
    } finally {
      snapping.current = false;
      lock(false);
    }
  }
  useEffect(() => {
    const dialog = modal.current!,
      view = video.current!;
    dialog.showModal();
    let stream: MediaStream | undefined,
      closed = false,
      timer = 0,
      previous: Corners = [],
      stable = 0;
    function stop() {
      stream?.getTracks().forEach((t) => t.stop());
    }
    async function check() {
      if (closed) return;
      try {
        if (
          !view.videoWidth ||
          document.hidden ||
          !armed.current ||
          snapping.current
        ) {
          previous = [];
          stable = 0;
          return;
        }
        const canvas = frame(view, 540),
          im = canvas
            .getContext("2d")!
            .getImageData(0, 0, canvas.width, canvas.height);
        const result = await vision(canvas);
        if (closed || !armed.current || document.hidden || snapping.current)
          return;
        const pts =
          Array.isArray(result) && valid(result) && supported(im, result)
            ? result
            : [];
        draw(pts);
        const problem = quality(im);
        const still =
          pts.length &&
          previous.length &&
          pts.every(
            ([x, y], i) =>
              Math.hypot(x - previous[i][0], y - previous[i][1]) < 0.018,
          );
        previous = pts;
        stable = still && !problem ? stable + 1 : 0;
        say(
          problem ||
            (!pts.length
              ? "Fit all four edges inside the frame"
              : automatic.current
                ? "Hold steady"
                : "Ready to capture"),
        );
        if (stable >= 2 && automatic.current) {
          stable = 0;
          await snap();
        }
      } catch {
        say("Live edges unavailable. Capture manually.");
        return;
      } finally {
        if (!closed)
          timer = window.setTimeout(check, armed.current ? 650 : 1000);
      }
    }
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 2560 },
            height: { ideal: 1920 },
          },
          audio: false,
        });
        if (closed) {
          stop();
          return;
        }
        view.srcObject = stream;
        await view.play();
        if (closed) return;
        active.current = true;
        setReady(true);
        say("Fit all four edges inside the frame");
        void check();
      } catch {
        stop();
        if (!closed)
          say("Camera unavailable. Use the device camera or import a file.");
      }
    }
    void start();
    return () => {
      closed = true;
      active.current = false;
      clearTimeout(timer);
      stop();
      view.srcObject = null;
      dialog.close();
    };
  }, []);
  const full =
    files.length >= 50 ||
    files.reduce((s, f) => s + f.size, 0) > 90 * 1024 ** 2;
  return (
    <dialog
      ref={modal}
      className="capture"
      onCancel={(e) => {
        e.preventDefault();
        if (!files.length || confirm("Discard captured pages?")) finish([]);
      }}
    >
      <div className="finderView">
        <video ref={video} muted playsInline />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none">
          {points.length > 0 && (
            <polygon
              points={points.join(" ")}
              fill="#09845522"
              stroke="#00f6b1"
              strokeWidth=".006"
            />
          )}
        </svg>
      </div>
      <p role="status">{hint}</p>
      <div className="row">
        <label>
          <input
            type="checkbox"
            defaultChecked
            onChange={(e) => {
              automatic.current = e.target.checked;
            }}
          />{" "}
          Auto capture
        </label>
        <button disabled={!ready || locked || full} onClick={() => void snap()}>
          Capture now
        </button>
        {files.length > 0 && (
          <>
            <button
              disabled={locked || full}
              onClick={() => {
                armed.current = true;
                say("Hold steady");
              }}
            >
              Next page
            </button>
            <button
              className="primary"
              disabled={locked}
              onClick={() => finish(files)}
            >
              Import {files.length} captured
            </button>
          </>
        )}
        {!ready && <button onClick={fallback}>Device camera</button>}
        <button
          onClick={() => {
            if (!files.length || confirm("Discard captured pages?")) finish([]);
          }}
        >
          Cancel
        </button>
      </div>
    </dialog>
  );
}
