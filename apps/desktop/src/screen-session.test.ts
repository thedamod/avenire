import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

// Exercise the real IPC handlers; replace only the desktop, transport and native boundaries.
const mocks = vi.hoisted(() => {
  const displays = [
    {
      id: 1,
      bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
      workArea: { x: -1920, y: 0, width: 1920, height: 1040 },
    },
    {
      id: 2,
      bounds: { x: 0, y: 0, width: 2560, height: 1440 },
      workArea: { x: 0, y: 0, width: 2560, height: 1400 },
    },
  ];
  const monitors = displays.map((display, index) => ({
    name: `DP-${index + 1}`,
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width * (index === 0 ? 1 : 1.5),
    height: display.bounds.height * (index === 0 ? 1 : 1.5),
    scale: index === 0 ? 1 : 1.5,
    transform: 0,
    disabled: false,
    dpmsStatus: true,
    mirrorOf: "none",
  }));
  return {
    monitors,
    setupCompleted: true,
    setupComplete: vi.fn(),
    shortcutApply: vi.fn(async (_choices: unknown, _enabled: boolean) => {}),
    shortcutInspect: vi.fn(async () => ({
      backend: "hyprland",
      state: "not-configured",
      note: "Allow global hotkeys to install desktop shortcuts.",
      conflicts: { capture: false, prompt: false },
    })),
    startupErrors: [] as string[],
    wayland: false,
    hyprland: false,
    command: vi.fn(async (command: string, _args?: unknown, _options?: unknown) => ({
      stdout: command === "hyprctl" ? JSON.stringify(monitors) : Buffer.from("screen-png"),
      stderr: "",
    })),
    nativeEnabled: false,
    nativeRequest: vi.fn(async (_method: string, _params?: unknown): Promise<any> => ({})),
    nativeCapture: vi.fn(async (): Promise<any> => ({})),
    nativeCreated: vi.fn(),
    nativeDisposed: vi.fn(),
    failNative: () => {},
    invalidate: () => {},
    activeScreen: "left",
    pointer: { x: -100, y: 100 },
    displays,
    windows: [] as any[],
    ipc: new Map<string, (...args: any[]) => any>(),
    appEvents: new Map<string, (...args: any[]) => unknown>(),
    shortcuts: new Map<string, () => void>(),
    session: {
      fetch: vi.fn(),
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    },
  };
});
vi.mock("./hyprland-shortcuts.ts", () => ({
  HyprlandShortcuts: class {
    apply = mocks.shortcutApply;
    inspect = mocks.shortcutInspect;
  },
}));
vi.mock("./config.ts", () => ({
  appUrl: "https://app.avenire.space",
  defaultCaptureShortcut: "Ctrl+Shift+Space",
  defaultPromptShortcut: "Alt+Space",
  fallbackPromptShortcut: "Alt+Shift+Space",
  captureConfigHome: "",
  linuxAppImage: "",
  get isHyprland() {
    return mocks.hyprland;
  },
  get isWayland() {
    return mocks.wayland;
  },
}));
vi.mock("node:child_process", async (original) => ({
  ...(await original<typeof import("node:child_process")>()),
  execFile: Object.assign(vi.fn(), { [Symbol.for("nodejs.util.promisify.custom")]: mocks.command }),
}));
vi.mock("./capture/diagnostics.ts", () => ({
  initializeCaptureLog: vi.fn(),
  captureLog: vi.fn(),
  captureError: () => ({}),
  captureLogPath: () => undefined,
}));
vi.mock("./capture/identity.ts", () => ({
  loadInstallIdentity: () => ({ deviceId: "test-device" }),
}));
vi.mock("./capture/registry.ts", () => ({
  LocalOriginRegistry: class {
    load = async () => {};
    downloads = () => [];
  },
}));
vi.mock("./capture/pairing.ts", () => ({
  PairingAuthority: class {
    load = async () => {};
    setOwner = vi.fn();
    refreshToken = async () => {};
  },
}));
vi.mock("./capture-overlay.ts", () => ({
  captureOverlayAssetsAvailable: () => false,
  CaptureOverlay: class {
    clear = vi.fn();
  },
}));
vi.mock("./capture/collect.ts", () => ({
  setCaptureDeviceId: vi.fn(),
  collectSnapshot: vi.fn(),
  instantCapture: vi.fn(),
}));
vi.mock("./capture/native.ts", () => ({
  startNativePoll: () => () => {},
  clearNativeCache: vi.fn(),
}));
vi.mock("./capture/foreground.ts", () => ({ startForegroundPoll: () => () => {} }));
vi.mock("./capture/collectors/ps-queue.ts", () => ({ prewarmPowerShell: async () => {} }));
vi.mock("./capture/tabs.ts", () => ({
  extensionChannel: undefined,
  resetTabsOwner: vi.fn(),
  startTabsReceiver: vi.fn(),
  stopTabsReceiver: vi.fn(),
  latestTabs: () => [],
  tabsReceiverAvailable: () => true,
}));
vi.mock("./capture/session.ts", () => ({ captureUploadSession: () => vi.fn() }));
vi.mock("./auth.ts", () => ({
  DesktopAuth: class {
    start = async () => {};
    close = vi.fn();
  },
  isProviderAuthUrl: () => false,
}));
vi.mock("./setup.ts", () => ({
  DesktopSetup: class {
    get completed() {
      return mocks.setupCompleted;
    }
    saveShortcuts = async () => {};
    complete = async (choice: unknown) => {
      mocks.setupComplete(choice);
      mocks.setupCompleted = true;
    };
    foregroundCapture = false;
    load = async () => {};
  },
}));
vi.mock("./native-overlay.ts", () => ({
  loadNativeOverlayConfig: () => ({
    get enabled() {
      return mocks.nativeEnabled;
    },
    executable: "/fake",
  }),
  NativeOverlay: class {
    constructor(_config: unknown, _dismiss: unknown, invalidate: () => void, fail: () => void) {
      mocks.invalidate = invalidate;
      mocks.failNative = fail;
      mocks.nativeCreated();
    }
    available = true;
    request = mocks.nativeRequest;
    capture = mocks.nativeCapture;
    dispose = mocks.nativeDisposed;
  },
}));
vi.mock("electron", () => ({
  app: {
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    on: (event: string, callback: (...args: any[]) => unknown) =>
      mocks.appEvents.set(event, callback),
    getAppPath: () => "/test",
    getPath: () => "/test",
    quit: vi.fn(),
  },
  BrowserWindow: class {
    options;
    events = new Map<string, (...args: any[]) => unknown>();
    webContents = {
      session: mocks.session,
      mainFrame: { url: "https://app.avenire.space/" },
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      on: vi.fn(),
      setBackgroundThrottling: vi.fn(),
    };
    constructor(options: Record<string, unknown>) {
      this.options = options;
      mocks.windows.push(this);
    }
    isDestroyed = () => false;
    isFocused = () => false;
    isVisible = () => true;
    getBounds = () => ({ x: 0, y: 0, width: 400, height: 420 });
    getOpacity = () => 1;
    setOpacity = vi.fn();
    loadURL = async () => {};
    loadFile = async (path: string) => {
      this.webContents.mainFrame.url = pathToFileURL(path).href;
    };
    once = (event: string, callback: (...args: any[]) => unknown) =>
      this.events.set(event, callback);
    on = (event: string, callback: (...args: any[]) => unknown) => this.events.set(event, callback);
    show = vi.fn();
    focus = vi.fn();
    setBounds = vi.fn();
    setAlwaysOnTop = vi.fn();
    setMenu = vi.fn();
    setVisibleOnAllWorkspaces = vi.fn();
    destroy = vi.fn();
    close = vi.fn();
  },
  screen: {
    getCursorScreenPoint: () => ({ ...mocks.pointer }),
    getDisplayNearestPoint: (point: { x: number }) => mocks.displays[point.x < 0 ? 0 : 1],
    getAllDisplays: () => mocks.displays,
  },
  globalShortcut: {
    register: (accelerator: string, callback: () => void) => {
      mocks.shortcuts.set(accelerator, callback);
      return true;
    },
    unregister: vi.fn(),
    unregisterAll: vi.fn(),
  },
  ipcMain: {
    handle: (channel: string, handler: (...args: any[]) => unknown) =>
      mocks.ipc.set(channel, handler),
  },
  Menu: { buildFromTemplate: (template: unknown) => template, setApplicationMenu: vi.fn() },
  nativeImage: {
    createFromBuffer: () => ({
      isEmpty: () => false,
      getSize: () => ({ width: 100, height: 100 }),
      toPNG: () => Buffer.from("screen-png"),
    }),
    createFromPath: () => ({ resize: () => ({ setTemplateImage: vi.fn() }) }),
  },
  dialog: {
    showErrorBox: (_title: string, message: string) => mocks.startupErrors.push(message),
    showMessageBox: vi.fn(),
  },
  shell: { openExternal: vi.fn() },
  Tray: class {
    setToolTip = vi.fn();
    setContextMenu = vi.fn();
    on = vi.fn();
    destroy = vi.fn();
  },
}));
function frame(data = "png") {
  return {
    screenId: mocks.activeScreen,
    data,
    mimeType: "image/png",
    capturedAt: "now",
    width: 100,
    height: 100,
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.windows.length = mocks.startupErrors.length = 0;
  mocks.shortcuts.clear();
  mocks.ipc.clear();
  mocks.appEvents.clear();
  mocks.setupCompleted = true;
  mocks.nativeEnabled = mocks.wayland = mocks.hyprland = false;
  mocks.activeScreen = "left";
  mocks.pointer = { x: -100, y: 100 };
  mocks.nativeCapture.mockImplementation(async () => frame());
  mocks.nativeRequest.mockImplementation(async (method, params: any) => {
    if (method === "select_screen") mocks.activeScreen = params.screenId;
    return method === "get_cursor"
      ? {
          globalX: mocks.pointer.x,
          globalY: mocks.pointer.y,
          screenId: mocks.activeScreen,
          inBounds: false,
          observedAt: "now",
        }
      : {
          screens: mocks.displays.map((display, index) => ({
            id: index === 0 ? "left" : "right",
            ...display.bounds,
          })),
          rotation: { x: 0, y: 0 },
          visualizationMode: "3d",
          visualizationVisible: false,
          visualizationInteractive: false,
          sceneTitle: "",
        };
  });
});

function sender({ webContents }: Electron.BrowserWindow) {
  return { sender: webContents, senderFrame: webContents.mainFrame };
}

function currentPrompt() {
  const prompt = mocks.windows.at(-1)!;
  prompt.webContents.mainFrame.url = "https://app.avenire.space/prompt";
  const event = sender(prompt);
  const context = () => mocks.ipc.get("avenire:prompt-capture-context")!(event);
  const read = async () =>
    mocks.ipc.get("avenire:read-screen")!(event, (await context()).sessionId);
  return { prompt, event, context, read };
}

afterEach(() => {
  mocks.appEvents.get("before-quit")?.();
});

it("keeps disabled screen reads discoverable without native startup; checks owner, operator and revocation", async () => {
  await import("./main.ts");
  await vi.waitFor(() => {
    expect(mocks.startupErrors).toEqual([]);
    expect(mocks.shortcuts.has("Alt+Space")).toBe(true);
  });
  const appSender = sender(mocks.windows[0]!);
  mocks.ipc.get("avenire:capture-ready")!(appSender, true, "screen-owner");
  mocks.nativeEnabled = true;
  mocks.shortcuts.get("Alt+Space")!();
  const { prompt, event, context, read } = currentPrompt();
  expect(mocks.ipc.get("avenire:native-overlay-available")!(event)).toBe(true);
  expect(mocks.nativeCreated).not.toHaveBeenCalled();
  expect(mocks.session.fetch).not.toHaveBeenCalled();
  const grant = { userId: "screen-owner", sessionId: "screen-session", enabled: false };
  mocks.session.fetch.mockImplementation(async () => Response.json(grant));
  expect(await read()).toMatchObject({
    status: "disabled",
    message: expect.stringContaining("Settings → Capture"),
  });
  expect(mocks.nativeCreated).not.toHaveBeenCalled();
  expect(mocks.nativeCapture).not.toHaveBeenCalled();
  mocks.nativeEnabled = false;
  await expect(read()).rejects.toThrow("operator");
  expect(mocks.nativeCreated).not.toHaveBeenCalled();
  mocks.nativeEnabled = true;
  grant.enabled = true;
  expect((await read()).capture).toMatchObject({ data: "png", screenId: "left" });
  mocks.pointer = { x: 100, y: 100 };
  expect((await read()).capture).toMatchObject({ data: "png", screenId: "right" });
  expect(mocks.nativeRequest).toHaveBeenCalledWith("select_screen", { screenId: "right" });
  expect(mocks.nativeCreated).toHaveBeenCalledOnce();
  mocks.nativeCapture.mockImplementationOnce(async () => {
    const captured = frame();
    mocks.pointer = { x: -100, y: 100 };
    return captured;
  });
  // Pointer movement during acquisition cannot relabel a frame from another monitor.
  expect((await read()).capture.screenId).toBe("right");
  const annotate = mocks.ipc.get("avenire:native-overlay-annotate")!;
  const session = (await context()).sessionId;
  const item = { id: "mark", kind: "label", x: 0.5, y: 0.5 };
  await expect(annotate(event, session, [{ ...item, text: "x".repeat(513) }])).rejects.toThrow();
  await expect(annotate(event, session, [{ ...item, color: "red" }])).rejects.toThrow();
  const invalidItems = [
    [null],
    [item, item],
    [{ ...item, width: 0.6 }],
    [{ ...item, x: NaN }],
    Array.from({ length: 129 }, (_, i) => ({ ...item, id: String(i) })),
  ];
  await Promise.all(
    invalidItems.map((items) => expect(annotate(event, session, items)).rejects.toThrow()),
  );
  await expect(annotate(appSender, session, [item])).rejects.toThrow("Untrusted");
  expect(mocks.nativeRequest).not.toHaveBeenCalledWith("annotate", expect.anything());
  await annotate(event, session, [item]);
  expect(mocks.nativeRequest).toHaveBeenCalledWith("annotate", { items: [item] });

  // Remove must discard the retained pixels and interactive figure, even on refocus.
  await mocks.ipc.get("avenire:native-overlay-clear")!(event, session);
  expect(mocks.nativeDisposed).toHaveBeenCalledOnce();
  expect((await context()).capture).toBeNull();
  await expect(mocks.ipc.get("avenire:read-screen")!(event, session)).rejects.toThrow("Stale");

  // Removing the image while a read is in flight must leave the text prompt visible.
  const pending = await context();
  mocks.nativeCapture.mockImplementationOnce(async () => {
    await mocks.ipc.get("avenire:native-overlay-clear")!(event, pending.sessionId);
    return frame("removed");
  });
  await expect(read()).rejects.toThrow("Stale");
  expect(prompt.setOpacity).toHaveBeenLastCalledWith(1);
  expect((await context()).capture).toBeNull();

  // A second reader cannot switch displays while the first one owns the frame.
  mocks.nativeCapture.mockImplementationOnce(async () => {
    await expect(read()).rejects.toThrow("already running");
    mocks.invalidate();
    return frame("invalidated");
  });
  await expect(read()).rejects.toThrow("Screen changed");
  expect((await context()).capture).toBeNull();
  expect(prompt.setOpacity).toHaveBeenLastCalledWith(1);
  const disposed = mocks.nativeDisposed.mock.calls.length;
  mocks.nativeRequest.mockRejectedValueOnce(new Error("inspect failed"));
  await expect(read()).rejects.toThrow("inspect failed");
  expect(mocks.nativeDisposed).toHaveBeenCalledTimes(disposed + 1);
  expect((await context()).capture).toBeNull();
  mocks.nativeCapture.mockImplementationOnce(async () => ({ ...frame(), screenId: "other" }));
  await expect(read()).rejects.toThrow("Stale native display selection");
  expect((await context()).capture).toBeNull();

  // A native crash during the final permission lookup must prevent pixel delivery.
  mocks.nativeCapture.mockImplementationOnce(async () => {
    mocks.session.fetch.mockImplementationOnce(async () => {
      mocks.failNative();
      return Response.json(grant);
    });
    return frame("secret");
  });
  await expect(read()).rejects.toThrow("Stale");
  expect((await context()).capture).toBeNull();
  const disconnected = mocks.displays[0]!;
  mocks.nativeCapture.mockImplementationOnce(async () => {
    mocks.displays.shift();
    return frame("png");
  });
  await expect(read()).rejects.toThrow("selected display changed");
  mocks.displays.unshift(disconnected);
  mocks.nativeCapture.mockImplementationOnce(async () => {
    grant.enabled = false;
    return frame("secret");
  });
  await expect(read()).rejects.toThrow("revoked");
  expect((await context()).capture).toBeNull();
  grant.enabled = true;
  mocks.session.fetch.mockRejectedValueOnce(new Error("offline"));
  await expect(read()).rejects.toThrow("offline");
  const created = mocks.nativeCreated.mock.calls.length;
  mocks.session.fetch.mockResolvedValueOnce(Response.json({ ...grant, userId: "another-owner" }));
  await expect(read()).rejects.toThrow("account changed");
  expect(mocks.nativeCreated).toHaveBeenCalledTimes(created);
  const stale = (await context()).sessionId;
  mocks.ipc.get("avenire:capture-ready")!(appSender, false);
  await expect(mocks.ipc.get("avenire:read-screen")!(event, stale)).rejects.toThrow("Stale");
});

it.runIf(process.platform === "linux")(
  "captures each cursor-selected Wayland output at compositor scale and rejects unmappable outputs",
  async () => {
    mocks.wayland = mocks.hyprland = true;
    mocks.nativeEnabled = true;
    mocks.session.fetch.mockImplementation(async () =>
      Response.json({ userId: "wayland-owner", sessionId: "wayland-session", enabled: true }),
    );
    await import("./main.ts");
    await vi.waitFor(() => expect(mocks.windows.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(mocks.shortcutInspect).toHaveBeenCalled());
    expect(mocks.shortcutApply).not.toHaveBeenCalled(); // Existing users must also explicitly Allow.
    const main = mocks.windows[0]!;
    mocks.ipc.get("avenire:capture-ready")!(sender(main), true, "wayland-owner");
    mocks.appEvents.get("second-instance")!(undefined, ["avenire", "--avenire-prompt"]);
    await vi.waitFor(() => expect(mocks.windows.at(-1)?.options.title).toBe("Avenire Ask Ava"));
    const { read, context, prompt } = currentPrompt();
    const first = await read();
    expect(first.capture.screenId).toBe("left");
    expect(mocks.command).toHaveBeenCalledWith(
      "grim",
      ["-c", "-o", "DP-1", "-"],
      expect.any(Object),
    );
    mocks.pointer = { x: 100, y: 100 };
    mocks.command.mockImplementation(async (command) => {
      if (command === "hyprctl") return { stdout: JSON.stringify(mocks.monitors), stderr: "" };
      mocks.pointer = { x: -100, y: 100 };
      return { stdout: Buffer.from("screen-png"), stderr: "" };
    });
    const second = await read();
    expect(second.capture.screenId).toBe("right");
    expect(second.capture.cursor.globalX).toBe(100);
    expect(
      mocks.command.mock.calls.filter(([command]) => command === "grim").map((call) => call[1]),
    ).toEqual([
      ["-c", "-o", "DP-1", "-"],
      ["-c", "-o", "DP-2", "-"],
    ]);
    mocks.monitors[0]!.transform = 1;
    const screenshots = mocks.command.mock.calls.filter(([command]) => command === "grim").length;
    await expect(read()).rejects.toThrow("rotated or mirrored");
    expect(mocks.command.mock.calls.filter(([command]) => command === "grim")).toHaveLength(
      screenshots,
    );
    mocks.monitors[0]!.transform = 0;
    expect(mocks.nativeCapture).not.toHaveBeenCalled();

    mocks.nativeRequest.mockClear();
    // A changed mapping during grim must discard the captured pixels and restore the prompt.
    mocks.command.mockImplementation(async (command) => {
      if (command === "hyprctl") return { stdout: JSON.stringify(mocks.monitors), stderr: "" };
      mocks.monitors[0]!.name = "replacement";
      return { stdout: Buffer.from("private"), stderr: "" };
    });
    await expect(read()).rejects.toThrow("Wayland output changed");
    mocks.monitors[0]!.name = "DP-1";
    expect(mocks.nativeRequest).toHaveBeenCalledWith("resume_capture", { fresh: false });
    expect(mocks.nativeRequest).not.toHaveBeenCalledWith(
      "resume_capture",
      expect.objectContaining({ fresh: true }),
    );
    expect((await context()).capture).toBeNull();
    expect(prompt.setOpacity).toHaveBeenLastCalledWith(1);
    mocks.command.mockClear();

    // Account teardown while the compositor is answering must stop acquisition.
    let lookups = 0;
    mocks.command.mockImplementation(async (command) => {
      if (command === "hyprctl") {
        if (++lookups === 2) mocks.ipc.get("avenire:capture-ready")!(sender(main), false);
        return { stdout: JSON.stringify(mocks.monitors), stderr: "" };
      }
      return { stdout: Buffer.from("screen-png"), stderr: "" };
    });
    await expect(read()).rejects.toThrow("Stale");
    expect(mocks.command.mock.calls.filter(([command]) => command === "grim")).toHaveLength(0);
  },
);

it.runIf(process.platform === "linux")(
  "onboarding installs compositor shortcuts only on explicit Allow, and reports failure without enabling",
  async () => {
    mocks.wayland = mocks.hyprland = true;
    mocks.setupCompleted = false;
    await import("./main.ts");
    await vi.waitFor(() => expect(mocks.ipc.has("avenire:setup-hotkeys")).toBe(true));
    await vi.waitFor(() => expect(mocks.windows.length).toBeGreaterThan(0));
    const event = sender(mocks.windows[0]!);
    const status = mocks.ipc.get("avenire:setup-status")!;
    const allow = mocks.ipc.get("avenire:setup-hotkeys")!;
    const choices = { capture: "Control+Shift+C", prompt: "Alt+Space" };
    await status(event);
    await status(event);
    expect(mocks.shortcutApply).not.toHaveBeenCalled();
    await mocks.ipc.get("avenire:setup-shortcuts")!(event, choices);
    expect(mocks.shortcutApply).not.toHaveBeenCalled();
    await expect(
      allow({ ...event, senderFrame: { url: event.senderFrame.url } }, true),
    ).rejects.toThrow("Untrusted");
    expect(mocks.shortcutApply).not.toHaveBeenCalled();
    const duplicate = { capture: "Alt+Space", prompt: "Alt+Space" };
    await mocks.ipc.get("avenire:setup-shortcuts")!(event, duplicate);
    expect((await allow(event, false)).hotkeysEnabled).toBe(false);
    expect(mocks.shortcutApply).toHaveBeenLastCalledWith(duplicate, false);
    await mocks.ipc.get("avenire:setup-shortcuts")!(event, choices);
    mocks.shortcutApply.mockRejectedValueOnce(new Error("Desktop shortcut is already in use"));
    await expect(allow(event, true)).rejects.toThrow("already in use");
    expect((await status(event)).hotkeysEnabled).toBe(false);
    expect((await allow(event, true)).hotkeysEnabled).toBe(true);
    expect(mocks.shortcutApply).toHaveBeenLastCalledWith(choices, true);
    expect(mocks.shortcuts.size).toBe(0); // No simultaneous XWayland grab for compositor-owned keys.
    await allow(event, false);
    const complete = mocks.ipc.get("avenire:setup-complete")!;
    await expect(
      complete(event, { foregroundCapture: false, hotkeysEnabled: true }),
    ).rejects.toThrow("Allow global hotkeys first");
    await complete(event, { foregroundCapture: false, shortcuts: duplicate });
    expect(mocks.setupComplete).toHaveBeenLastCalledWith({
      foregroundCapture: false,
      hotkeysEnabled: false,
      shortcuts: choices,
    });
  },
);

it.runIf(process.platform === "linux").each([0, 1])(
  "anchors Ask Ava and handles focus loss with Hyprland follow_mouse = %i",
  async (followMouse) => {
    mocks.wayland = mocks.hyprland = true;
    mocks.command.mockImplementation(async (_command, args) => ({
      stdout:
        Array.isArray(args) && args.includes("getoption")
          ? JSON.stringify({ int: followMouse })
          : "ok",
      stderr: "",
    }));
    await import("./main.ts");
    await vi.waitFor(() => expect(mocks.windows.length).toBeGreaterThan(0));
    mocks.appEvents.get("second-instance")!(undefined, ["avenire", "--avenire-prompt"]);
    await vi.waitFor(() => expect(mocks.windows.at(-1)?.options.title).toBe("Avenire Ask Ava"));
    const { prompt, event } = currentPrompt();
    expect(prompt.setBounds).toHaveBeenCalledWith({ x: -412, y: 608, width: 400, height: 420 });
    const main = mocks.windows[0]!;
    mocks.ipc.get("avenire:capture-ready")!(sender(main), true, "initial-owner");
    expect(prompt.destroy).not.toHaveBeenCalled();
    mocks.ipc.get("avenire:prompt-fit")!(event, 50);
    expect(prompt.setBounds).toHaveBeenLastCalledWith({ x: -412, y: 978, width: 400, height: 50 });
    prompt.events.get("show")!();
    prompt.events.get("focus")!();
    prompt.events.get("blur")!();
    expect(prompt.destroy).toHaveBeenCalledTimes(followMouse === 1 ? 0 : 1);
  },
);
