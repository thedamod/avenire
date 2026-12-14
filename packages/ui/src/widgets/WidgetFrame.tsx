"use client";

import * as Option from "effect/Option";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WIDGET_THEME_TOKENS } from "../styles/tokens.ts";
import { cn } from "../lib/utils.ts";
import { decodeWidgetMessage, WIDGET_IFRAME_SANDBOX } from "./protocol.ts";

export interface WidgetFrameProps {
  url: string;
  title: string;
  colorScheme: "light" | "dark";
  tokens: Readonly<Record<string, string>>;
  initialHeight?: number;
  maxHeight?: number;
  loadTimeoutMs?: number;
  className?: string;
  onError?: (message: string) => void;
}

export function WidgetFrame(props: WidgetFrameProps) {
  const [attempt, setAttempt] = useState(0);
  return (
    <FrameAttempt
      key={`${props.url}:${attempt}`}
      {...props}
      retry={() => setAttempt((value) => value + 1)}
    />
  );
}

function FrameAttempt({
  url,
  title,
  colorScheme,
  tokens,
  initialHeight = 320,
  maxHeight = 1200,
  loadTimeoutMs = 30_000,
  className,
  onError,
  retry,
}: WidgetFrameProps & { retry: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [active, setActive] = useState(() => typeof IntersectionObserver === "undefined");
  // Opaque-origin frames cannot reliably send the app session. Resolve the
  // permanent asset in the parent and only give the sandbox a short-lived URL.
  const asset = /^(?:https?:\/\/[^/]+)?(\/a\/[\w.-]+)(?:[?#]|$)/i.exec(url)?.[1];
  const [source, setSource] = useState(asset ? undefined : url);
  const ready = useRef(false);
  const failed = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [height, setHeight] = useState(initialHeight);
  const [error, setError] = useState<string | null>(null);
  const fail = useCallback(
    (message: string) => {
      if (failed.current) return;
      failed.current = true;
      clearTimeout(timer.current);
      setError(message);
      onError?.(message);
    },
    [onError],
  );
  const postTheme = useCallback(
    () =>
      frameRef.current?.contentWindow?.postMessage(
        {
          type: "avenire:theme",
          colorScheme,
          tokens: { ...tokens, ...WIDGET_THEME_TOKENS[colorScheme] },
        },
        "*",
      ),
    [colorScheme, tokens],
  );

  useEffect(() => {
    if (active || !containerRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setActive(true);
          observer.disconnect();
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [active]);

  useEffect(() => {
    if (!active || !asset || source || error) return;
    const controller = new AbortController();
    const { signal } = controller;
    void (async () => {
      const response = await fetch(asset + "?embed=1", {
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal,
      });
      if (signal.aborted) return;
      if (response.status === 401) return fail("Sign in again to load this visual.");
      if (!response.ok) return fail("This visual couldn't load.");
      const data: unknown = await response.json();
      if (signal.aborted) return;
      const target =
        data && typeof data === "object" && "url" in data && typeof data.url === "string"
          ? new URL(data.url)
          : null;
      if (
        !target ||
        !/^https?:$/.test(target.protocol) ||
        target.username ||
        target.password ||
        !/^\/w\/[\w.-]+$/.test(target.pathname)
      ) {
        return fail("This visual couldn't load.");
      }
      setSource(target.href);
    })().catch(() => {
      if (!signal.aborted) fail("This visual couldn't load.");
    });
    return () => controller.abort();
  }, [active, asset, source, error, fail]);

  // Register during the commit: a cached document may post ready before passive effects.
  useLayoutEffect(() => {
    const receive = (event: MessageEvent) => {
      const source = frameRef.current?.contentWindow;
      if (!source || event.source !== source || failed.current) return;
      const decoded = decodeWidgetMessage(event.data);
      if (Option.isNone(decoded)) return;
      switch (decoded.value.type) {
        case "avenire:widget:height":
          setHeight(Math.max(40, Math.min(Math.max(40, maxHeight), decoded.value.height)));
          break;
        case "avenire:widget:ready":
          ready.current = true;
          clearTimeout(timer.current);
          postTheme();
          break;
        case "avenire:widget:error":
          fail(decoded.value.message || "This visual couldn't load.");
          break;
      }
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [postTheme, maxHeight, fail]);

  useEffect(() => {
    if (!active || ready.current || failed.current) return;
    timer.current = setTimeout(() => fail("This visual couldn't load."), loadTimeoutMs);
    return () => clearTimeout(timer.current);
  }, [active, loadTimeoutMs, fail]);

  // React delegates iframe errors, but native error events do not bubble.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const handleError = () => fail("This visual couldn't load.");
    frame?.addEventListener("error", handleError);
    return () => frame?.removeEventListener("error", handleError);
  }, [active, source, fail]);

  useEffect(() => {
    if (ready.current && !failed.current) postTheme();
  }, [postTheme]);

  return (
    <div
      ref={containerRef}
      role="figure"
      aria-label={title}
      data-slot="widget-frame"
      className={cn("overflow-hidden", className)}
      style={{ height }}
    >
      {error !== null ? (
        <div
          role="alert"
          className="flex h-full flex-col items-center justify-center gap-3 p-4 text-sm"
        >
          <p className="text-muted-foreground">{error}</p>
          <button
            type="button"
            className="rounded-md border border-border px-3 py-2 text-card-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            onClick={retry}
          >
            Retry
          </button>
        </div>
      ) : active && source ? (
        <iframe
          ref={frameRef}
          src={source}
          title={title}
          sandbox={WIDGET_IFRAME_SANDBOX}
          referrerPolicy="no-referrer"
          loading="eager"
          allow=""
          className="block h-full"
          style={{ width: "100%", border: 0, colorScheme }}
          onError={() => fail("This visual couldn't load.")}
        />
      ) : null}
    </div>
  );
}
