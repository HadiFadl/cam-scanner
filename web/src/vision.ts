import url from "@techstark/opencv-js/dist/opencv.js?url";
export type Corners = [number, number][];
export function valid(c: Corners) {
  return (
    Array.isArray(c) &&
    c.length === 4 &&
    c.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
    ) &&
    c.every(([x, y], i) => {
      const [a, b] = c[(i + 1) % 4],
        [d, e] = c[(i + 2) % 4];
      return (a - x) * (e - y) - (b - y) * (d - x) > 0.01;
    })
  );
}
export function vision(
  canvas: HTMLCanvasElement,
  corners?: Corners,
  visible = false,
): Promise<ImageData | Corners | null> {
  return new Promise((resolve, reject) => {
    const worker = corners
      ? new Worker(new URL("./warp.worker.ts", import.meta.url), { type: "module" })
      : new Worker(import.meta.env.BASE_URL + "vision.js");
    const stop = () => {
      worker.terminate();
      clearTimeout(timer);
    };
    const fail = () => {
      stop();
      reject(Error("Scan failed. Keep the original or try another crop."));
    };
    const timer = setTimeout(fail, 45000);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      stop();
      if (data === "failed" || data?.error) fail();
      else if (corners && data?.pixels)
        resolve(new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height));
      else resolve(data);
    };
    const image = canvas
      .getContext("2d")!
      .getImageData(0, 0, canvas.width, canvas.height);
    worker.postMessage(
      { image, corners, visible, url: new URL(url, location.href).href },
      [image.data.buffer],
    );
  });
}
