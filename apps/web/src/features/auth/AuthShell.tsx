"use client";
import { useId, useLayoutEffect, useRef } from "react";
import { MeshGradient } from "./MeshGradient";
import { wordmark } from "./wordmark";

export function Wordmark({
  frosted = false,
  welcome = false,
}: {
  frosted?: boolean;
  welcome?: boolean;
}) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const startedHere = useRef(false);
  useLayoutEffect(() => {
    const key = welcome ? "avenire-welcome" : "avenire-wordmark";
    let played = false;
    try {
      played = sessionStorage.getItem(key) === "1";
      sessionStorage.setItem(key, "1");
    } catch {
      /* Storage can be disabled. */
    }
    if (
      (played && !startedHere.current) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    startedHere.current = true;
    const paths = svg.current?.querySelectorAll("path");
    if (!paths) return;
    const main = paths[0];
    const dot = paths[1];
    if (!main || !dot) return;
    const length = main.getTotalLength();
    main.style.strokeDasharray = `${length}`;
    const easing =
      getComputedStyle(main).getPropertyValue("--ease-out").trim() ||
      "cubic-bezier(0.23, 1, 0.32, 1)";
    const draw = main.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], {
      duration: 2000,
      easing,
    });
    const pop = dot.animate(
      [
        { opacity: 0, transform: "scale(.9)" },
        { opacity: 1, transform: "scale(1)" },
      ],
      { duration: 180, delay: 1700, fill: "backwards", easing },
    );
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const stop = () => {
      if (reduce.matches) {
        draw.cancel();
        pop.cancel();
      }
    };
    reduce.addEventListener("change", stop);
    return () => {
      draw.cancel();
      pop.cancel();
      reduce.removeEventListener("change", stop);
    };
  }, [welcome]);
  return (
    <svg
      ref={svg}
      className="auth-wordmark"
      viewBox={wordmark.viewBox}
      role="img"
      aria-label="Avenire"
      fill="none"
      stroke={frosted ? `url(#${id})` : "white"}
      strokeWidth={wordmark.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {frosted && (
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="68" x2="0" y2="154">
            <stop stopColor="#e1fff8" />
            <stop offset=".38" stopColor="#97f7e5" />
            <stop offset=".72" stopColor="#47decd" />
            <stop offset="1" stopColor="#1fb5b6" />
          </linearGradient>
          <filter id={`${id}-edge`} colorInterpolationFilters="sRGB">
            <feOffset in="SourceAlpha" dy="1" result="inset" />
            <feComposite in="SourceAlpha" in2="inset" operator="out" result="rim" />
            <feFlood floodColor="#fff" floodOpacity=".55" />
            <feComposite in2="rim" operator="in" />
            <feComposite in2="SourceGraphic" operator="atop" />
          </filter>
        </defs>
      )}
      <g filter={frosted ? `url(#${id}-edge)` : undefined}>
        <path d={wordmark.path} />
        <path className="auth-wordmark-dot" d={wordmark.dot} />
      </g>
    </svg>
  );
}
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-shell dark">
      <div className="auth-brand">
        <MeshGradient className="auth-mesh" />
        <div className="auth-dim" />
        <Wordmark frosted />
      </div>
      <div className="auth-form-panel">
        <div className="auth-form-container">{children}</div>
      </div>
    </main>
  );
}
