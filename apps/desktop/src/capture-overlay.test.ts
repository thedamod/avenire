import { afterEach, expect, it, vi } from "vite-plus/test";
import { CaptureOverlay, overlayBounds } from "./capture-overlay.ts";
import { CAPTURE_TOAST_VISIBLE_MS } from "./bridge.ts";

const area = { x: -1920, y: 24, width: 1920, height: 1056 };
vi.mock("electron", () => ({
  BrowserWindow: class {
    bounds: Electron.Rectangle;
    constructor(bounds: Electron.Rectangle) {
      this.bounds = bounds;
    }
    webContents = { on: vi.fn(), send: vi.fn(), setWindowOpenHandler: vi.fn() };
    on = vi.fn();
    loadFile = vi.fn(async () => {});
    setMenu = vi.fn();
    setAlwaysOnTop = vi.fn();
    setVisibleOnAllWorkspaces = vi.fn();
    setIgnoreMouseEvents = vi.fn();
    isDestroyed = () => false;
    getBounds = () => this.bounds;
    setBounds = (bounds: Electron.Rectangle) => (this.bounds = bounds);
    showInactive = vi.fn();
    hide = vi.fn();
    destroy = vi.fn();
  },
  screen: {
    getCursorScreenPoint: () => ({ x: -100, y: 100 }),
    getDisplayNearestPoint: () => ({ workArea: area }),
  },
}));

afterEach(() => vi.useRealTimers());

it("anchors the capture popup in the selected display's work area after resizing", () => {
  expect(overlayBounds(area, 66)).toEqual({ width: 404, height: 66, x: -408, y: 1010 });
});

it("hides stalled capture progress even if the renderer misses the exit", () => {
  vi.useFakeTimers();
  const overlay = new CaptureOverlay("/overlay.html", "/preload.cjs");
  overlay.begin("owner", { id: "capture", items: [] });
  vi.advanceTimersByTime(4000);
  overlay.submitting("owner", "capture");
  overlay.setHovered(true);
  vi.advanceTimersByTime(1000);
  expect(overlay.state?.closing).toBe(true);
  vi.advanceTimersByTime(250);
  expect(overlay.window.hide).toHaveBeenCalledTimes(1);

  overlay.receipt("owner", "capture", { files: [], skipped: [], blocked: [] });
  expect(overlay.state?.phase).toBe("done");
  expect(overlay.window.showInactive).toHaveBeenCalledTimes(1);
  overlay.dispose();
});

it("gives a visible receipt its own timeout and lets the user interact on hover", () => {
  vi.useFakeTimers();
  const overlay = new CaptureOverlay("/overlay.html", "/preload.cjs");
  overlay.begin("owner", { id: "capture", items: [] });
  vi.advanceTimersByTime(4500);
  overlay.submitting("owner", "capture");
  overlay.receipt("owner", "capture", { files: [], skipped: [], blocked: [] });
  vi.advanceTimersByTime(CAPTURE_TOAST_VISIBLE_MS - 1);
  expect(overlay.state?.closing).toBeUndefined();

  overlay.setHovered(true);
  vi.advanceTimersByTime(1);
  expect(overlay.state?.closing).toBeUndefined();
  overlay.setHovered(false);
  vi.advanceTimersByTime(250);
  expect(overlay.window.hide).toHaveBeenCalledTimes(1);
  overlay.dispose();
});

it.runIf(process.platform === "linux")("takes pointer input immediately on Linux", () => {
  const overlay = new CaptureOverlay("/overlay.html", "/preload.cjs");
  overlay.begin("owner", { id: "capture", items: [] });
  overlay.setHovered(true);
  overlay.setHovered(false);
  expect(overlay.window.setIgnoreMouseEvents).not.toHaveBeenCalled();
  overlay.dispose();
});
