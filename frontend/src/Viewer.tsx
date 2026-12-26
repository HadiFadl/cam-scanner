import { tr } from "../../ui/i18n";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minus,
  Plus,
  Columns2,
} from "lucide-react";
import { asset, type Page, type Point } from "./api";

export const full: Point[] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
export function valid(points: Point[]) {
  return (
    points.length === 4 &&
    points.every(([x, y], i) => {
      const [u, v] = points[(i + 1) % 4],
        [a, b] = points[(i + 2) % 4];
      return (
        x >= 0 &&
        x <= 1 &&
        y >= 0 &&
        y <= 1 &&
        (u - x) * (b - v) - (v - y) * (a - u) > 0.0005
      );
    })
  );
}
export const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function mapped(
  x: number,
  y: number,
  r: Pick<DOMRect, "left" | "top" | "width" | "height">,
): Point {
  return [clamp((x - r.left) / r.width), clamp((y - r.top) / r.height)];
}
export function adjust(p: Point[], i: number, next: Point, rect: boolean) {
  const result = p.slice();
  result[i] = next;
  if (rect) {
    const horizontal = i ^ 1,
      vertical = 3 - i;
    result[horizontal] = [p[horizontal][0], next[1]];
    result[vertical] = [next[0], p[vertical][1]];
    if (result[0][0] >= result[2][0] || result[0][1] >= result[2][1]) return p;
  }
  return valid(result) ? result : p;
}
export const zoomBy = (zoom: number, factor: number) =>
  Math.min(8, Math.max(0.2, zoom * factor));
export type Mode = "Enhanced" | "Original" | "Side by side" | "Divider";
export function Polygon({
  points,
  set,
  rect,
}: {
  points: Point[];
  set: (p: Point[]) => void;
  rect: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const d = points.map(([x, y]) => x * 100 + "," + y * 100).join(" ");
  return (
    <div className="polygon" ref={ref}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        <path
          fill="#08223888"
          fillRule="evenodd"
          d={"M0 0H100V100H0Z M" + d + "Z"}
        />
        <polygon
          points={d}
          stroke="#0ed3b8"
          vectorEffect="non-scaling-stroke"
          strokeWidth="2.5"
          fill="none"
        />
      </svg>
      {points.map(([x, y], i) => (
        <button
          key={i}
          className="corner"
          style={{ left: x * 100 + "%", top: y * 100 + "%" }}
          aria-label={tr(
            [
              "Top left corner",
              "Top right corner",
              "Bottom right corner",
              "Bottom left corner",
            ][i],
          )}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              set(
                adjust(
                  points,
                  i,
                  mapped(
                    e.clientX,
                    e.clientY,
                    ref.current!.getBoundingClientRect(),
                  ),
                  rect,
                ),
              );
          }}
          onKeyDown={(e) => {
            const move: Record<string, Point> = {
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
            };
            if (move[e.key]) {
              e.preventDefault();
              e.stopPropagation();
              const [a, b] = move[e.key];
              set(
                adjust(
                  points,
                  i,
                  [clamp(x + a * 0.005), clamp(y + b * 0.005)],
                  rect,
                ),
              );
            }
          }}
        />
      ))}
    </div>
  );
}
type Props = {
  internal: boolean;
  page: Page;
  index: number;
  count: number;
  go: (i: number) => void;
  mode: Mode;
  setMode: (m: Mode) => void;
  points: Point[] | null;
  setPoints: (p: Point[]) => void;
  rect: boolean;
  busy: boolean;
};
export function Viewer({
  internal,
  page,
  index,
  count,
  go,
  mode,
  setMode,
  points,
  setPoints,
  rect,
  busy,
}: Props) {
  const area = useRef<HTMLDivElement>(null),
    drag = useRef<Point | null>(null);
  const [size, resize] = useState<Point>([600, 500]),
    [zoom, scale] = useState(1),
    [pan, setPan] = useState<Point>([0, 0]),
    [divider, slide] = useState(50);
  const side = !points && mode === "Side by side",
    split = !points && mode === "Divider";
  const original = !!points || mode === "Original" || !page.result;
  const [w, h] =
    internal && page.result?.uncut
      ? page.result.uncut
      : original
        ? page.info.size
        : page.result!.dimensions;
  const fit = Math.min(
    (size[0] - (side ? 92 : 64)) / w / (side ? 2 : 1),
    (size[1] - 92) / h,
  );
  const style = { width: w * fit * zoom, height: h * fit * zoom };
  const reset = () => {
    scale(1);
    setPan([0, 0]);
  };
  useEffect(() => {
    const observer = new ResizeObserver(([r]) =>
      resize([r.contentRect.width, r.contentRect.height]),
    );
    observer.observe(area.current!);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    reset();
  }, [page.id, mode, !!points]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,select,dialog")) return;
      if (["+", "=", "-"].includes(e.key)) {
        e.preventDefault();
        scale((z) => zoomBy(z, e.key === "-" ? 0.8 : 1.25));
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const img = (kind: string) =>
    asset(
      page,
      internal && page.result?.uncut ? "uncut" : original ? "original" : kind,
    );
  return (
    <section className="viewer" aria-label={tr("Page preview")}>
      <div className="viewtop">
        <span>
          {points
            ? tr("Adjust corners")
            : page.info.kind === "image"
              ? tr("Image")
              : page.info.kind.toUpperCase() + " · PDF"}
        </span>
        {!points && (
          <select
            aria-label={tr("Comparison mode")}
            value={mode}
            onChange={(e) => setMode(e.target.value as Mode)}
          >
            {["Enhanced", "Original", "Side by side", "Divider"].map((m) => (
              <option key={m} value={m}>
                {tr(m)}
              </option>
            ))}
          </select>
        )}
      </div>
      <div
        ref={area}
        className="surface"
        dir="ltr"
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button,input")) return;
          drag.current = [e.clientX - pan[0], e.clientY - pan[1]];
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setPan([e.clientX - drag.current[0], e.clientY - drag.current[1]]);
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <div
          className="planes"
          style={{ transform: "translate(" + pan[0] + "px," + pan[1] + "px)" }}
        >
          {side && (
            <div className="plane" style={style}>
              <img
                src={img("before")}
                draggable={false}
                alt={tr("Before enhancement")}
              />
              <b>{tr("Before")}</b>
            </div>
          )}
          <div className="plane" style={style}>
            <img
              key={img("preview")}
              src={img("preview")}
              alt={original ? tr("Original source") : tr("Processed preview")}
              draggable={false}
            />
            {points && <Polygon points={points} set={setPoints} rect={rect} />}
            {(side || split) && <b className="after">{tr("After")}</b>}
            {split && (
              <>
                <img
                  style={{ clipPath: "inset(0 " + (100 - divider) + "% 0 0)" }}
                  src={img("before")}
                  alt={tr("Before enhancement")}
                  draggable={false}
                />
                <b>{tr("Before")}</b>
                <div className="divider" style={{ left: divider + "%" }}>
                  <Columns2 />
                </div>
                <input
                  type="range"
                  aria-label={tr("Comparison divider")}
                  min={0}
                  max={100}
                  value={divider}
                  onChange={(e) => slide(+e.target.value)}
                />
              </>
            )}
          </div>
        </div>
        {busy && (
          <span className="busy" role="status">
            {tr("Updating preview…")}
          </span>
        )}
      </div>
      <div className="zoom">
        <button
          aria-label={tr("Previous page")}
          disabled={index === 0}
          onClick={() => go(index - 1)}
        >
          <ChevronLeft />
        </button>
        <span>
          {index + 1} / {count}
        </span>
        <button
          aria-label={tr("Next page")}
          disabled={index === count - 1}
          onClick={() => go(index + 1)}
        >
          <ChevronRight />
        </button>
        <i />
        <button
          aria-label={tr("Zoom out")}
          onClick={() => scale(zoomBy(zoom, 0.8))}
        >
          <Minus />
        </button>
        <button
          title={tr("Actual preview size")}
          onClick={() => {
            setPan([0, 0]);
            scale(1 / fit);
          }}
        >
          {Math.round(fit * zoom * 100)}%
        </button>
        <button
          aria-label={tr("Zoom in")}
          onClick={() => scale(zoomBy(zoom, 1.25))}
        >
          <Plus />
        </button>
        <button aria-label={tr("Fit to screen")} onClick={reset}>
          <Maximize />
        </button>
      </div>
    </section>
  );
}
