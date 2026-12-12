"use client";
import { useEffect, useState } from "react";

export function DesktopView({ runId }: { runId: string }) {
  const [frame, show] = useState<string>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined, url: string | undefined;
    async function update() {
      if (document.visibilityState === "visible") {
        try {
          const response = await fetch(`/api/ruth/cloud/${encodeURIComponent(runId)}/screen`, {
            signal: abort.signal,
            cache: "no-store",
          });
          if (!response.ok || response.headers.get("content-type") !== "image/png")
            throw new Error("Desktop unavailable");
          const blob = await response.blob();
          if (abort.signal.aborted) return;
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob);
          show(url);
          fail(false);
        } catch {
          if (abort.signal.aborted) return;
          show(undefined);
          fail(true);
        }
      }
      timer = window.setTimeout(update, 3000);
    }
    void update();
    return () => {
      abort.abort();
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [runId]);
  return frame ? (
    <img alt="Current Cloud desktop" className="my-3 w-full rounded-xl" src={frame} />
  ) : (
    <p role="status">{failed ? "Desktop unavailable. Retrying…" : "Connecting to desktop…"}</p>
  );
}
