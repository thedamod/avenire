import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { Providers } from "../../app/providers";
import AppLayoutClient from "../../app/(app)/AppLayoutClient";
import { HomePage } from "./HomePage";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
}));

it("server renders usable Home controls without a loading or empty-library flash", () => {
  const html = renderToString(
    <Providers>
      <AppLayoutClient>
        <HomePage />
      </AppLayoutClient>
    </Providers>,
  );
  expect(html).toContain("New notebook");
  expect(html).toContain("Add context");
  expect(html).not.toContain('aria-label="Loading"');
  expect(html).not.toContain('data-slot="skeleton"');
  expect(html).not.toContain("No chats or tasks yet");
});
