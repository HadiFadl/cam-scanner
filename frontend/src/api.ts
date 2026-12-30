export const base = "/api/v1";
export type Point = [number, number];
export type Enhancement = {
  preset: string;
  trim_whitespace?: boolean;
  padding?: number;
  max_trim?: number;
  relative_trim?: number[] | null;
  preserve_colors?: boolean;
  threshold?: string;
  [k: string]: number | string | boolean | number[] | null | undefined;
};
export type Settings = {
  rotation: number;
  automatic: boolean;
  allow_clipped_crop?: boolean;
  deskew: boolean;
  rasterize: boolean;
  corners: Point[] | null;
  enhancement: Enhancement;
};
export const defaults: Settings = {
  rotation: 0,
  automatic: false,
  deskew: false,
  rasterize: false,
  corners: null,
  enhancement: { preset: "original" },
};
export type Prefs = {
  recognition?: import("./Recognition").OCR;
  theme: string;
  locale?: import("../../ui/i18n").Locale;
  edge: number;
  preset: string;
  trim: boolean;
  automatic: boolean;
  allow_clipped_crop?: boolean;
  profile: string;
  dpi: number | null;
  concurrency: number;
};
export type Page = {
  id: string;
  pos: number;
  status: string;
  revision: number;
  settings: Settings;
  info: {
    name: string;
    kind: string;
    size: Point;
    native: boolean;
    warnings: string[];
    features: boolean;
    signed: boolean;
    hidden?: number;
  };
  result: null | {
    key: string;
    warnings: string[];
    uncut?: Point;
    dimensions: Point;
    normalized?: Point[];
    suggestion?: Point[];
    boundaries?: { points: Point[]; score: number }[];
    confidence?: number;
    review_required?: boolean;
    enhancement?: {
      route?: string;
      reasons?: string[];
      before?: Record<string, number>;
      after?: Record<string, number>;
      fallback?: string[];
      cropped?: number[];
      proposed?: number[];
    };
  };
};
export type Project = {
  local_crop_review?: boolean;
  id: string;
  name: string;
  revision: number;
  pages: Page[];
};
export type Card = {
  indexed_count?: number;
  id: string;
  name: string;
  modified: number;
  count: number;
  thumbnail: string | null;
};
export type Job = {
  id: string;
  doc: string;
  kind: string;
  state: string;
  progress: number;
  total: number;
  error?: string;
  output?: {
    pages?: string[];
    size?: number;
    filename?: string;
    warnings?: string[];
  };
};
export const presets = {
  original: "Original",
  auto: "Auto Enhance",
  magic_color: "Magic Color",
  grayscale: "Grayscale",
  black_white: "Black & White",
  photo: "Photo Enhance",
  optical: "Optical Scan",
  official: "Official Document",
  receipt: "Receipt Scan",
  book: "Book Scan",
  high_contrast: "High Contrast Text",
};
export const profiles = {
  balanced: "Balanced",
  high: "High quality",
  maximum: "Maximum quality",
  compact: "Compact",
  minimum: "Minimum size",
  lossless: "Lossless",
  custom: "Custom",
};
export const bytes = (n: number) =>
  n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.ceil(n / 1024) + " KB";
export async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(base + path, {
    method,
    headers: { "X-SmartScan": "1", "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.message || "Request failed. Retry or reload the page.");
  return data;
}
export function upload(
  doc: string,
  files: File[],
  progress: (v: number) => void,
  password?: string,
): Promise<Job> {
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest(),
      form = new FormData();
    files.forEach((f) => form.append("files", f));
    if (password) form.append("password", password);
    req.open("POST", base + "/documents/" + doc + "/files");
    req.setRequestHeader("X-SmartScan", "1");
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded / e.total) * 100));
    };
    req.responseType = "json";
    req.onload = () =>
      req.status === 202
        ? resolve(req.response)
        : reject(
            Error(
              req.response?.message ||
                "Could not import. Check file type and size.",
            ),
          );
    req.timeout = 120000;
    req.onerror = req.ontimeout = () =>
      reject(
        Error("Local server unavailable. Check the application and retry."),
      );
    req.send(form);
  });
}
export async function poll(job: Job, show: (j: Job) => void, interval = 800) {
  const end = Date.now() + 600000;
  while (["queued", "running"].includes(job.state)) {
    show(job);
    if (Date.now() > end)
      throw Error(
        "Job is taking too long. Reopen the project to check status.",
      );
    await new Promise((r) => setTimeout(r, interval));
    job = await api<Job>("/jobs/" + job.id);
  }
  show(job);
  if (!["completed", "review"].includes(job.state))
    throw Error(job.error || "Operation " + job.state);
  return job;
}
export const asset = (page: Page, kind: string) =>
  base + "/pages/" + page.id + "/" + kind + "?revision=" + page.revision;
