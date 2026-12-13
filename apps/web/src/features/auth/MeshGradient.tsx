"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@avenire/ui/lib/utils";

/** Ink, indigo, periwinkle, orchid and lilac from the landing page's Dawn ramp. */
const MESH_COLORS = ["#090920", "#3b3fa8", "#abc4ff", "#a85bea", "#d9b8ff"] as const;

const VERTEX = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif
  varying vec2 v_uv;
  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_mouse;
  uniform vec3 u_colors[5];

  float bloom(vec2 p, vec2 radius) {
    vec2 q = p / radius;
    return exp(-dot(q, q));
  }

  void main() {
    // Keep positions relative to the viewport, correcting only the radii for aspect.
    vec2 p = v_uv - 0.5;
    float aspect = u_resolution.x / u_resolution.y;
    vec2 scale = sqrt(vec2(aspect, 1.0 / aspect));
    float t = u_time;
    vec2 drift = 0.10 * vec2(sin(t * 0.82), cos(t * 0.67)) + 0.025 * u_mouse;
    vec2 q = p - drift;
    q.y += 0.095 * sin(5.2 * q.x + t * 0.71) - 0.38 * q.x;
    q.x += 0.075 * sin(6.0 * q.y - t * 0.61);
    float haze = bloom(q * scale, vec2(0.58, 0.36));
    float cool = bloom((q - vec2(-0.29, 0.21)) * scale, vec2(0.30, 0.16));
    float warm = bloom((q - vec2(0.29, -0.22)) * scale, vec2(0.34, 0.21));
    float rim = bloom((q - vec2(0.40, -0.13)) * scale, vec2(0.23, 0.09));
    vec3 col = mix(u_colors[0], u_colors[1], haze);
    col = mix(col, vec3(0.478, 0.424, 0.941), 0.66 * smoothstep(0.04, 0.65, cool + warm));
    col = mix(col, u_colors[2], cool);
    col = mix(col, u_colors[3], warm);
    col = mix(col, u_colors[4], 0.88 * rim);
    // Reserve contrast beneath the white lettering as the light moves behind it.
    col = mix(col, u_colors[0], 0.72 * bloom(p, vec2(0.42, 0.24)));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const hexToRgb = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

/** Same composition before the first frame and when WebGL is unavailable. */
const STATIC_MESH = `radial-gradient(ellipse 46% 28% at center, ${MESH_COLORS[0]}ee, transparent),
  radial-gradient(ellipse 49% 40% at 18% 25%, ${MESH_COLORS[2]}, transparent),
  radial-gradient(ellipse 52% 43% at 82% 72%, ${MESH_COLORS[3]}, transparent),
  radial-gradient(ellipse at center, ${MESH_COLORS[1]}, ${MESH_COLORS[0]})`;

/**
 * Animated mesh gradient. Kept cheap: renders at a fraction of device pixels (the image is
 * a soft blur, so resolution is invisible), stops when the tab is hidden or the canvas is
 * offscreen, and draws a single still frame under prefers-reduced-motion.
 */
export function MeshGradient({
  className,
  speed = 0.5,
  resolutionScale = 0.5,
  initialTime = 7,
}: {
  className?: string;
  speed?: number;
  resolutionScale?: number;
  initialTime?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { alpha: false, antialias: false });
    if (!canvas || !gl) return;

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    // eslint-disable-next-line react/hooks -- WebGL API, not a React hook.
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, "u_resolution");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    gl.uniform3fv(
      gl.getUniformLocation(program, "u_colors"),
      new Float32Array(MESH_COLORS.flatMap(hexToRgb)),
    );

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const target = { x: 0, y: 0 };
    const mouse = { x: 0, y: 0 };
    let visible = true;
    let frame = 0;
    // Time only advances while frames are drawn, so resuming does not jump.
    let elapsed = initialTime;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(
        Math.min(window.devicePixelRatio || 1, 2) * resolutionScale,
        800 / Math.max(canvas.clientWidth, canvas.clientHeight, 1),
      );
      const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uResolution, width, height);
    };

    const draw = () => {
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const tick = (now: number) => {
      if (now - last < 32) {
        frame = requestAnimationFrame(tick);
        return;
      }
      elapsed += (Math.min(now - last, 64) / 1000) * speed;
      last = now;
      // Ease toward the pointer instead of snapping to it.
      mouse.x += (target.x - mouse.x) * 0.04;
      mouse.y += (target.y - mouse.y) * 0.04;
      draw();
      frame = requestAnimationFrame(tick);
    };

    const sync = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resize();
      draw();
      if (reduceMotion.matches || !visible || document.hidden || gl.isContextLost()) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const onPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height || reduceMotion.matches) return;
      target.x = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width) * 2 - 1));
      target.y = Math.max(-1, Math.min(1, 1 - ((event.clientY - rect.top) / rect.height) * 2));
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      sync();
    });
    observer.observe(canvas);
    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (frame === 0) draw();
    });
    resizeObserver.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    reduceMotion.addEventListener("change", sync);
    if (finePointer) window.addEventListener("pointermove", onPointer, { passive: true });

    const lost = (event: Event) => {
      event.preventDefault();
      cancelAnimationFrame(frame);
      setReady(false);
    };
    const restored = () => setGeneration((value) => value + 1);
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    sync();
    setReady(true);

    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      observer.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduceMotion.removeEventListener("change", sync);
      window.removeEventListener("pointermove", onPointer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buffer);
    };
  }, [speed, resolutionScale, initialTime, generation]);

  return (
    <div
      aria-hidden
      className={cn("overflow-hidden", className)}
      style={{ background: STATIC_MESH }}
    >
      <canvas
        ref={canvasRef}
        className="auth-mesh-canvas block size-full"
        style={{ opacity: ready ? 1 : 0 }}
        data-ready={ready || undefined}
      />
    </div>
  );
}
