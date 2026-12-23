import { it, expect, vi, afterEach, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  act,
} from "@testing-library/react";
import { adjust, full, mapped, valid, zoomBy } from "./Viewer";
import { Library } from "./Library";
import { Editor } from "./Editor";
import { defaults, type Page, type Prefs } from "./api";
import { ErrorBox, Progress } from "./ui";
const prefs: Prefs = {
  theme: "light",
  edge: 1200,
  preset: "original",
  profile: "balanced",
  dpi: null,
  automatic: false,
  concurrency: 2,
  trim: false,
};
const page = (id: string): Page => ({
  id,
  pos: 0,
  revision: 0,
  status: "ready",
  settings: defaults,
  info: {
    name: id,
    kind: "image",
    native: false,
    size: [500, 600],
    warnings: ["Low resolution"],
    features: false,
    signed: false,
  },
  result: { key: id, warnings: [], dimensions: [500, 600] },
});
const project = {
  id: "doc",
  name: "Samples",
  revision: 0,
  pages: [page("one"), page("two")],
};
const button = (name: string) => screen.getByRole("button", { name });
const mock = vi.fn();
beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    mock.mockReset().mockImplementation(async () => Response.json(project)),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function editor() {
  render(<Editor id="doc" prefs={prefs} refresh={0} choose={vi.fn()} />);
  await screen.findByText("Samples");
}
it("maps pointer coordinates through zoom and pan and clamps outside points", () => {
  expect(
    mapped(350, 100, { left: -50, top: 50, width: 800, height: 200 }),
  ).toEqual([0.5, 0.25]);
  expect(mapped(0, 500, { left: 20, top: 50, width: 100, height: 50 })).toEqual(
    [0, 1],
  );
  expect(zoomBy(7, 2)).toBe(8);
  expect(zoomBy(0.3, 0.5)).toBe(0.2);
});
it("rejects folds and maintains rectangular margins", () => {
  expect(valid(full)).toBe(true);
  expect(adjust(full, 0, [0.8, 0.9], false)).toBe(full);
  expect(adjust(full, 0, [0.1, 0.2], true)).toEqual([
    [0.1, 0.2],
    [1, 0.2],
    [1, 1],
    [0.1, 1],
  ]);
});
it("loads library cards and launches the file picker", async () => {
  mock.mockResolvedValueOnce(
    Response.json([{ ...project, thumbnail: "one", count: 2, modified: 0 }]),
  );
  const choose = vi.fn();
  render(
    <Library
      name="SmartScan"
      refresh={0}
      choose={choose}
      create={vi.fn()}
      fail={vi.fn()}
    />,
  );
  expect(screen.getByRole("status").textContent).toContain("Loading");
  expect((await screen.findByText("Samples")).closest("a")?.hash).toBe(
    "#/document/doc",
  );
  fireEvent.click(button("Browse files"));
  expect(choose).toHaveBeenCalledOnce();
});
it("exposes cancellation and actionable errors", () => {
  const retry = vi.fn();
  render(
    <>
      <Progress
        job={{
          id: "j",
          doc: "d",
          kind: "process",
          state: "running",
          progress: 1,
          total: 2,
        }}
      />
      <ErrorBox message="Invalid file" clear={vi.fn()} retry={retry} />
    </>,
  );
  expect(screen.getByRole("alert").textContent).toContain("Invalid file");
  expect(screen.getByRole("status").textContent).toContain("1/2");
  fireEvent.click(button("Retry"));
  expect(retry).toHaveBeenCalledOnce();
});
it("navigates thumbnails, shows review warnings and sends ordered ids", async () => {
  await editor();
  expect(screen.getByText("Low resolution")).toBeTruthy();
  expect(button("Page 2").querySelector("img")?.src).toContain(
    "/two/thumbnail",
  );
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(
    screen.getByAltText("Processed preview").getAttribute("src"),
  ).toContain("/two/");
  fireEvent.click(button("Page 1"));
  await act(async () => fireEvent.click(button("Move down")));
  expect(JSON.parse(mock.mock.calls[1][1].body).ids).toEqual(["two", "one"]);
});
it("groups slider gestures and rejects late preview completion", async () => {
  await editor();
  vi.useFakeTimers();
  const slider = screen.getByLabelText("Contrast") as HTMLInputElement;
  fireEvent.click(button("Magic Color"));
  for (const value of [0.22, 0.25, 0.28])
    fireEvent.change(slider, { target: { value } });
  expect(slider.value).toBe("0.28");
  expect(mock).toHaveBeenCalledTimes(1);
  let finish!: (res: Response) => void;
  mock
    .mockResolvedValueOnce(Response.json({ ...page("one"), revision: 1 }))
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
  await act(async () => vi.advanceTimersByTimeAsync(325));
  expect(
    JSON.parse(mock.mock.calls[1][1].body).settings.enhancement,
  ).toMatchObject({ contrast: 0.28, preset: "magic_color" });
  fireEvent.click(button("Undo"));
  expect(button("Original").getAttribute("aria-pressed")).toBe("true");
  await act(async () => finish(Response.json({ state: "completed" })));
  expect(mock).toHaveBeenCalledTimes(3);
  fireEvent.click(button("Redo"));
  expect(slider.value).toBe("0.28");
});
it("scopes export and changes format", async () => {
  await editor();
  fireEvent.click(screen.getByLabelText("Select page 1"));
  fireEvent.click(button("Export"));
  fireEvent.click(screen.getByText("Only selected pages (1)"));
  fireEvent.click(button("PNG"));
  expect(button("PNG").getAttribute("aria-pressed")).toBe("true");
  expect(button("Export 1 page")).toBeTruthy();
});

it("offers installed models and distinguishes unavailable language packs", async () => {
  const { Options, initial } = await import("./Recognition");
  const choose = vi.fn();
  mock.mockResolvedValueOnce(
    Response.json({
      available: true,
      version: "tesseract 5",
      languages: ["eng", "ara", "osd"],
    }),
  );
  render(<Options value={initial} set={choose} />);
  await screen.findByText("tesseract 5");
  expect((button("French · missing") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(button("Arabic"));
  expect(choose.mock.calls[0][0].languages).toBe("eng+ara");
  fireEvent.change(screen.getByLabelText(/Text layout/), {
    target: { value: "11" },
  });
  expect(choose.mock.calls[1][0].psm).toBe(11);
});
it("links highlighted text to a stable page", async () => {
  const { Finder } = await import("./Recognition");
  mock.mockResolvedValueOnce(
    Response.json([
      {
        doc: "a",
        page: "b",
        name: "Report",
        snippet: "【ecole】 française",
        is_indexed: true,
        pos: 2,
      },
    ]),
  );
  render(<Finder />);
  fireEvent.change(screen.getByLabelText("Search text"), {
    target: { value: "école" },
  });
  const match = await screen.findByText("ecole");
  expect(match.tagName).toBe("MARK");
  expect(match.closest("a")?.hash).toBe("#/document/a?page=b");
});
it("only submits OCR settings when searchable PDF is selected", async () => {
  await editor();
  fireEvent.click(button("Export"));
  mock.mockImplementation(async (url: string) =>
    Response.json(
      url.includes("/ocr/status")
        ? { version: "tesseract 5", languages: ["eng"] }
        : { state: "completed", output: { filename: "a.pdf", size: 10 } },
    ),
  );
  fireEvent.click(screen.getByText("Searchable PDF"));
  await screen.findByText("tesseract 5");
  await act(async () => {
    fireEvent.click(button("Export 2 pages"));
  });
  expect(JSON.parse(mock.mock.calls.at(-1)![1].body).ocr.languages).toBe("eng");
});
