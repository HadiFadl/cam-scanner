import { tr } from "../../ui/i18n";
import { useState } from "react";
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
          const found = await vision(c);
          const detected = Array.isArray(found) && valid(found);
          say(
            detected
              ? "Review the detected edges."
              : "No reliable boundary. Set the four corners manually.",
          );
          set(
            detected
              ? found
              : (page.corners ?? [
                  [0, 0],
                  [1, 0],
                  [1, 1],
                  [0, 1],
                ]),
          );
          show(c.toDataURL());
        })
      }
    >
      {tr("Detect & crop")}
    </button>
  ) : (
    <Modal title={tr("Review crop")} wide close={() => set(null)}>
      <div className="crop">
        <p>
          {message}{" "}
          {tr("Drag handles or use arrow keys. Rotation follows cropping.")}
        </p>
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
              set(null);
            }}
          >
            {tr("Apply crop")}
          </button>
          <button onClick={() => set(null)}>{tr("Cancel")}</button>
        </div>
      </div>
    </Modal>
  );
}
