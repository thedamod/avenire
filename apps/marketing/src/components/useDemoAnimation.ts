import { useEffect, useRef } from "react";

/** Advance an explanatory demo only while visible; transient frames stay out of React. */
export function useDemoAnimation(
  prepare: (node: HTMLDivElement) => (seconds: number) => void,
  stillTime = 0,
  endTime = Infinity,
) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    const draw = prepare(node);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = false;
    let frame = 0;
    let elapsed = 0;
    let previous = 0;
    const tick = (now: number) => {
      elapsed += (now - previous) / 1000;
      previous = now;
      draw(elapsed);
      if (elapsed < endTime) frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      const running = visible && !document.hidden && !reduced.matches;
      node.dataset.running = String(running);
      if (reduced.matches) draw(stillTime);
      if (running) {
        previous = performance.now();
        draw(elapsed);
        if (elapsed < endTime) frame = requestAnimationFrame(tick);
      }
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    observer.observe(node);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [prepare, stillTime, endTime]);
  return root;
}
