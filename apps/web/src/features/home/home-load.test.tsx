// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { Providers } from "../../app/providers";
import AppLayoutClient from "../../app/(app)/AppLayoutClient";
import { HomePage } from "./HomePage";

const calls = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@avenire/client-runtime/rpc", async (original) => ({
  ...(await original<typeof import("@avenire/client-runtime/rpc")>()),
  stream: () => () => {},
  call: async (_runtime: unknown, load: (client: object) => unknown) =>
    load(
      new Proxy(
        {},
        {
          get: (_, name: string) => () => {
            calls.push(name);
            if (name === "library.home")
              return {
                noteCount: 3,
                sourceCount: 5,
                threads: [
                  { id: "chat", kind: "chat", title: "Existing chat", updatedAt: "2026-01-01" },
                ],
                runs: [],
                active: false,
              };
            if (name === "settings.get") return undefined;
            return [];
          },
        },
      ),
    ),
}));
it("does not load complete collections for the shelf or a recent chat menu", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <Providers>
          <AppLayoutClient>
            <HomePage />
          </AppLayoutClient>
        </Providers>,
      ),
    );
    expect(container.textContent).toContain("Existing chat");
    expect(calls.toSorted()).toEqual(["library.home", "library.listFolders", "settings.get"]);
    const attach = container.querySelector('[aria-label="Add context"]')!;
    await act(async () => {
      attach.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
    });
    expect(calls.filter((name) => name === "library.listFiles")).toHaveLength(1);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
