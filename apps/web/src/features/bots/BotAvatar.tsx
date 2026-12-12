"use client";

import { adornment, busyEyes, shapePaths, type Bot } from "@avenire/client-runtime/bots";
import { useEffect, useRef } from "react";

export function BotAvatar({
  bot,
  size = 40,
  interactive = false,
  working = false,
}: {
  bot: Bot;
  size?: number;
  interactive?: boolean;
  working?: boolean;
}) {
  const trim = adornment(bot);
  const root = useRef<SVGSVGElement>(null);
  const body = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  useEffect(() => {
    const svg = root.current;
    if (!svg || !interactive || working) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const pose = (x: number, y: number) => {
      if (body.current)
        body.current.style.transform = `translate(${x * 1.7}px,${y * 1.5}px) rotate(${x * 7}deg)`;
      if (eyes.current) eyes.current.style.transform = `translate(${x * 2.7}px,${y * 2}px)`;
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      pose(0, 0);
    };
    const move = (e: PointerEvent) => {
      if (motion.matches) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bounds = svg.getBoundingClientRect();
        if (
          !bounds.width ||
          Array.from(document.querySelectorAll("[data-bot-avatar]")).some(
            (el) => el !== svg && el.getClientRects().length,
          )
        ) {
          reset();
          return;
        }
        const dx = e.clientX - bounds.left - bounds.width / 2,
          dy = e.clientY - bounds.top - bounds.height / 2;
        const d = Math.max(bounds.width * 0.7, Math.hypot(dx, dy), 32);
        pose(dx / d, dy / d);
      });
    };
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", reset);
    window.addEventListener("touchend", reset);
    motion.addEventListener("change", reset);
    return () => {
      reset();
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", reset);
      window.removeEventListener("touchend", reset);
      motion.removeEventListener("change", reset);
    };
  }, [interactive, working]);
  const path = shapePaths[bot.shape];
  return (
    <svg
      ref={root}
      data-bot-avatar=""
      width={size}
      height={size}
      style={{ overflow: "visible", flexShrink: 0 }}
      viewBox="0 0 40 40"
      aria-hidden
    >
      <g ref={body} style={{ transformOrigin: "center", transition: "transform 230ms ease-out" }}>
        <path d={path} fill={bot.color} />
        <g ref={eyes} style={{ transition: "transform 105ms ease-out" }}>
          {working ? (
            <path
              d={busyEyes}
              stroke="#18151f"
              strokeWidth={2.4}
              fill="none"
              strokeLinecap="round"
            />
          ) : (
            [13, 27].map((x) => (
              <rect key={x} x={x - 1.95} y="17.5" width="3.9" height="7.4" rx="2" fill="#18151f" />
            ))
          )}
        </g>
        {trim.d && (
          <path
            d={trim.d}
            transform={trim.transform}
            stroke={trim.ink}
            strokeWidth={trim.cups ? 2.4 : 1.5}
            fill={trim.fill}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {trim.cups && (
          <path d={trim.cups} stroke={trim.ink} strokeWidth={5} strokeLinecap="round" />
        )}
      </g>
    </svg>
  );
}
