import { tr } from "../../ui/i18n";
import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { raster, type Page } from "./model";
import { vision, valid, type Corners } from "./vision";
export function Crop({
  page,
  apply,
  run,
}: {
  page: Page;
  apply: (p: Page) => void;
  run: (fn: () => Promise<void>) => Promise<void>;
}) {
  const [points, set] = useState<Corners | null>(null),
    [message, say] = useState("");
  const [src, show] = useState("");
  const [detecting, setDetecting] = useState(false);
  const generation = useRef(0);
  const preview = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => () => {
    generation.current++;
  }, []);
  function close() {
    generation.current++;
    setDetecting(false);
    set(null);
  }
  function detect(canvas: HTMLCanvasElement) {
    const current = ++generation.current;
    setDetecting(true);
    say("Looking for page edges. You can adjust corners manually.");
    void vision(canvas)
      .then((found) => {
        if (generation.current !== current) return;
        if (Array.isArray(found) && valid(found)) {
          set(found);
          say("Review detected edges. Drag handles or use arrow keys.");
        } else say("No reliable boundary found. Set four corners manually.");
      })
      .catch(() => {
        if (generation.current === current)
          say("Automatic detection unavailable. Adjust four corners manually.");
      })
      .finally(() => {
        if (generation.current === current) setDetecting(false);
      });
  }
  return !points ? (
    <button
      onClick={() =>
        run(async () => {
          const c = await raster(
            {
              ...page,
              skew: undefined,
              corners: undefined,
              rotation: 0,
              mode: undefined,
            },
            1100,
          );
          preview.current = c;
          show(c.toDataURL());
          set(page.corners ?? [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]);
          detect(c);
        })
      }
    >
      {tr("Detect & crop")}
    </button>
  ) : (
    <Modal title={tr("Review crop")} wide close={close}>
      <div className="crop">
        <p>
          {tr(message)} {tr("Rotation follows cropping.")}
        </p>
        <button
          disabled={detecting}
          onClick={() => {
            if (preview.current) detect(preview.current);
          }}
        >
          {tr(detecting ? "Detecting edges…" : "Auto-detect edges")}
        </button>
        <div className="bounds" dir="ltr">
          <img src={src} alt={tr("Source before rotation")} />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none">
            <polygon
              points={points.join(" ")}
              fill="#00766833"
              stroke="#00cba9"
              strokeWidth=".005"
            />
          </svg>
          {points.map(([x, y], j) => {
            function update(a: number, b: number) {
              const clip = (n: number) => Math.min(1, Math.max(0, n));
              generation.current++;
              setDetecting(false);
              say("Manual corners selected. Review and apply the crop.");
              set(points!.map((v, k) => (k === j ? [clip(a), clip(b)] : v)));
            }
            return (
              <button
                key={j}
                aria-label={tr("Corner {number}", { number: j + 1 })}
                style={{ left: x * 100 + "%", top: y * 100 + "%" }}
                onPointerDown={(e) =>
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                onPointerMove={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    const box =
                      e.currentTarget.parentElement!.getBoundingClientRect();
                    update(
                      (e.clientX - box.left) / box.width,
                      (e.clientY - box.top) / box.height,
                    );
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key.startsWith("Arrow")) {
                    e.preventDefault();
                    update(
                      x +
                        (e.key === "ArrowRight"
                          ? 0.005
                          : e.key === "ArrowLeft"
                            ? -0.005
                            : 0),
                      y +
                        (e.key === "ArrowDown"
                          ? 0.005
                          : e.key === "ArrowUp"
                            ? -0.005
                            : 0),
                    );
                  }
                }}
              >
                {j + 1}
              </button>
            );
          })}
        </div>
        <div className="row">
          <button
            className="primary"
            disabled={!valid(points)}
            onClick={() => {
              apply({
                ...page,
                skew: undefined,
                corners: points,
                refineEdges: false,
              });
              close();
            }}
          >
            {tr("Apply crop")}
          </button>
          <button onClick={close}>{tr("Cancel")}</button>
        </div>
      </div>
    </Modal>
  );
}
