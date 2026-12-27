import { tr } from "../../ui/i18n";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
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

function CapturePreview({ photo }: { photo: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(photo);
    const node = image.current!;
    node.src = url;
    return () => {
      node.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [photo]);
  return (
    <img
      ref={image}
      className="capturePreview"
      alt={tr("Captured page preview")}
    />
  );
}

export function Capture({
  finish,
  fallback,
  maxPages,
  maxBytes,
}: {
  finish: (pages: File[]) => void;
  fallback: () => void;
  maxPages: number;
  maxBytes: number;
}) {
  const title = useId();
  const reviewAction = useRef<HTMLButtonElement>(null);
  const captureAction = useRef<HTMLButtonElement>(null);
  const importAction = useRef<HTMLButtonElement>(null);
  const modal = useRef<HTMLDialogElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [hint, say] = useState("Starting camera…"),
    [points, draw] = useState<Corners>([]),
    [ready, setReady] = useState(false);
  const [files, save] = useState<File[]>([]),
    [photo, review] = useState<File | null>(null),
    [locked, lock] = useState(false);
  const active = useRef(false),
    snapping = useRef(false),
    queued = useRef({ pages: 0, bytes: 0 }),
    armed = useRef(true),
    automatic = useRef(true);
  async function snap() {
    if (
      !active.current ||
      snapping.current ||
      !video.current?.videoWidth ||
      queued.current.pages >= maxPages ||
      queued.current.bytes >= maxBytes
    )
      return;
    snapping.current = true;
    lock(true);
    armed.current = false;
    let canvas: HTMLCanvasElement | undefined;
    try {
      canvas = frame(video.current, 3600);
      const blob = await encode(canvas, "image/jpeg");
      if (active.current) {
        if (queued.current.bytes + blob.size > maxBytes) {
          say("Capture storage limit reached. Import the pages already kept.");
          return;
        }
        review(
          new File([blob], "Scan-" + Date.now() + ".jpg", {
            type: "image/jpeg",
          }),
        );
        say("Review the page before keeping it.");
      }
    } catch {
      say("Capture failed. Try again.");
    } finally {
      if (canvas) canvas.width = canvas.height = 0;
      snapping.current = false;
      lock(false);
    }
  }
  useLayoutEffect(() => {
    const dialog = modal.current!;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      queueMicrotask(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          document.activeElement === document.body
        )
          opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useEffect(() => {
    const view = video.current!;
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
          queued.current.pages >= maxPages ||
          queued.current.bytes >= maxBytes ||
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
    };
  }, []);
  useEffect(() => {
    if (photo) reviewAction.current?.focus();
  }, [photo]);
  const full = files.length >= maxPages || queued.current.bytes >= maxBytes;
  function discard() {
    if ((!photo && !files.length) || confirm(tr("Discard captured pages?")))
      finish([]);
  }
  function resume(message: string) {
    review(null);
    armed.current = false;
    say(message);
    requestAnimationFrame(() => {
      const action = captureAction.current;
      (action?.disabled ? importAction.current : action)?.focus();
    });
  }
  return (
    <dialog
      ref={modal}
      className="capture"
      aria-labelledby={title}
      onCancel={(event) => {
        event.preventDefault();
        discard();
      }}
    >
      <h2 id={title}>{photo ? tr("Review capture") : tr("Capture pages")}</h2>
      <div className="finderView" hidden={!!photo}>
        <video ref={video} muted playsInline />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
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
      {photo && <CapturePreview photo={photo} />}
      <p role="status">
        {full ? tr("Document capture limit reached.") : tr(hint)}
        {files.length > 0 &&
          " " +
            (files.length === 1
              ? tr("Page kept.")
              : tr("{count} pages kept.", { count: files.length }))}
      </p>
      <div className="row captureActions">
        {photo ? (
          <>
            <button
              onClick={() => resume("Position the page and capture again.")}
            >
              {tr("Retake")}
            </button>
            <button
              ref={reviewAction}
              className="primary"
              onClick={() => {
                queued.current.pages++;
                queued.current.bytes += photo.size;
                save([...files, photo]);
                resume("");
              }}
            >
              {tr("Keep page")}
            </button>
          </>
        ) : (
          <>
            <label>
              <input
                type="checkbox"
                defaultChecked={automatic.current}
                onChange={(e) => {
                  automatic.current = e.target.checked;
                }}
              />{" "}
              {tr("Auto capture")}
            </label>
            <button
              ref={captureAction}
              disabled={!ready || locked || full}
              onClick={() => void snap()}
            >
              {tr("Capture now")}
            </button>
            {files.length > 0 && (
              <>
                <button
                  disabled={locked || full}
                  onClick={() => {
                    armed.current = true;
                    say("Position the next page.");
                  }}
                >
                  {tr("Next page")}
                </button>
                <button
                  ref={importAction}
                  className="primary"
                  disabled={locked}
                  onClick={() => finish(files)}
                >
                  {tr("Import {count} captured", { count: files.length })}
                </button>
              </>
            )}
            {!ready && (
              <button onClick={fallback}>{tr("Device camera")}</button>
            )}
          </>
        )}
        <button onClick={discard}>{tr("Cancel")}</button>
      </div>
    </dialog>
  );
}
