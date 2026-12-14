"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@avenire/ui/lib/utils";

/** Mint light above ink, with periwinkle and lilac from the landing page below. */
const MESH_COLORS = ["#03050a", "#00bcb7", "#a6f8e4", "#849ff4", "#efccf6"] as const;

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

  // Soft ellipses overlap like light diffusing through frosted glass.
  float blob(vec2 p, vec2 center, vec2 spread) {
    vec2 d = (p - center) / spread;
    return exp(-dot(d, d));
  }

  void main() {
    float t = u_time;
    float aspect = u_resolution.x / u_resolution.y;
    float width = clamp(0.62 + 0.28 * aspect, 0.75, 1.32);
    vec2 p = v_uv - 0.5 - 0.025 * u_mouse;
    // A flowing distortion keeps the merged silhouettes from staying circular.
    p += vec2(0.055, 0.038) * sin(p.yx * vec2(7.0, 9.0) + vec2(t, -0.8*t));
    p.y += 0.024 * sin(5.0*p.x + 4.0*p.y + t*1.24);
    p.x *= width;

    vec2 tide = vec2(0.24*sin(0.82*t), 0.06*cos(0.67*t));
    float teal = blob(p, vec2(-0.30, 0.41) + tide, vec2(0.48, 0.24));
    float aqua = blob(p, vec2(0.36 + 0.12*cos(0.77*t), 0.42 - 0.085*sin(0.87*t)), vec2(0.39, 0.27));
    float mint = blob(p, vec2(0.44*cos(0.91*t), 0.56 + 0.055*sin(t)), vec2(0.48, 0.21));
    float blue = blob(p, vec2(-0.38 + 0.21*cos(t), -0.42 + 0.11*sin(0.68*t)), vec2(0.39, 0.24));
    float violet = blob(p, vec2(0.35 + 0.20*sin(t), -0.39 + 0.08*cos(1.15*t)), vec2(0.36, 0.25));
    float lilac = blob(p, vec2(0.33*sin(t*0.92), -0.55 + 0.08*cos(t)), vec2(0.52, 0.22));

    vec3 col = mix(u_colors[0], u_colors[3], 0.42 * smoothstep(0.18, 0.57, -p.y));
    col = mix(col, u_colors[1], 0.42 * smoothstep(0.18, 0.57, p.y));
    col = mix(col, u_colors[1], smoothstep(0.04, 1.2, teal + 0.84*aqua));
    col = mix(col, u_colors[2], smoothstep(0.04, 1.0, mint + 0.24*teal));
    col = mix(col, u_colors[3], smoothstep(0.06, 1.2, blue + 0.38*violet));
    col = mix(col, u_colors[4], smoothstep(0.02, 1.1, lilac + 0.82*violet));
    // Keep contrast fixed under the wordmark while light passes behind it.
    float ink = blob(v_uv - vec2(0.5, 0.54), vec2(0.0), vec2(0.45, 0.22));
    col = mix(col, u_colors[0], 0.94*smoothstep(0.1, 0.68, ink));
    // Dither the slow transitions in screen space so the frost never shimmers.
    float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(0.06711, 0.00584))));
    gl_FragColor = vec4(col + (grain - 0.5) * 0.012, 1.0);
  }
`;

const hexToRgb = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};

/** Same composition before the first frame and when WebGL is unavailable. */
const STATIC_MESH = `radial-gradient(ellipse 88% 48% at center, ${MESH_COLORS[0]} 40%, transparent),
  linear-gradient(${MESH_COLORS[2]}, ${MESH_COLORS[1]} 14%, #06374a 44%, #303970 65%, ${MESH_COLORS[3]} 88%, ${MESH_COLORS[4]})`;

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
