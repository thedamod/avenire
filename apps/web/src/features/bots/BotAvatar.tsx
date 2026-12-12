"use client";

import { accessoryPaths, shapePaths, type Bot } from "@avenire/client-runtime/bots";
import { useEffect, useId, useRef } from "react";

export function BotAvatar({ bot, size = 40 }: { bot: Bot; size?: number }) {
  const id = useId();
  const root = useRef<SVGSVGElement>(null);
  const body = useRef<SVGGElement>(null);
  const eyes = useRef<SVGGElement>(null);
  useEffect(() => {
    const svg = root.current;
    if (!svg || size < 26) return;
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
        if (!bounds.width) return;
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
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", reset);
      window.removeEventListener("touchend", reset);
      motion.removeEventListener("change", reset);
    };
  }, [size]);
  const path = shapePaths[bot.shape];
  return (
    <svg
      ref={root}
      width={size}
      height={size}
      style={{ overflow: "visible", flexShrink: 0 }}
      viewBox="0 0 40 40"
      aria-hidden
    >
      <defs>
        <radialGradient id={id} cx=".34" cy=".22" r=".8">
          <stop stopColor="white" stopOpacity=".5" />
          <stop offset=".52" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="#150728" stopOpacity=".24" />
        </radialGradient>
      </defs>
      <g ref={body} style={{ transformOrigin: "center", transition: "transform 230ms ease-out" }}>
        <path d={path} fill={bot.color} />
        <path d={path} fill={`url(#${id})`} />
        <g ref={eyes} style={{ transition: "transform 105ms ease-out" }}>
          {[13, 27].map((x) => (
            <g key={x}>
              <rect x={x - 1.95} y="17.5" width="3.9" height="7.4" rx="2" fill="#18151f" />
              <circle cx={x - 0.6} cy="19.2" r=".75" fill="#fff" />
            </g>
          ))}
        </g>
        {bot.accessory !== "None" && (
          <path
            d={accessoryPaths[bot.accessory]}
            stroke="#201c26"
            strokeWidth={bot.accessory === "Headphones" ? 2.6 : 1.55}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {bot.accessory === "Headphones" && (
          <path d="M3 19v7M37 19v7" stroke="#201c26" strokeWidth="5" strokeLinecap="round" />
        )}
      </g>
    </svg>
  );
}
