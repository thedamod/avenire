const mathSymbols: Readonly<Record<string, string>> = {
  alpha: "α",
  beta: "β",
  gamma: "γ",
  delta: "δ",
  epsilon: "ε",
  theta: "θ",
  lambda: "λ",
  mu: "μ",
  pi: "π",
  rho: "ρ",
  sigma: "σ",
  phi: "φ",
  omega: "ω",
  Delta: "Δ",
  Gamma: "Γ",
  Sigma: "Σ",
  Omega: "Ω",
  Pi: "Π",
  Phi: "Φ",
  cdot: "·",
  times: "×",
  div: "÷",
  pm: "±",
  leq: "≤",
  geq: "≥",
  neq: "≠",
  approx: "≈",
  infty: "∞",
  sum: "∑",
  prod: "∏",
  int: "∫",
  partial: "∂",
  sqrt: "√",
  to: "→",
  in: "∈",
  forall: "∀",
  exists: "∃",
  sin: "sin",
  cos: "cos",
  tan: "tan",
  log: "log",
  ln: "ln",
  left: "",
  right: "",
};
const scriptDigits = {
  "^": { characters: "0123456789+-=()in", glyphs: "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁱⁿ" },
  _: { characters: "0123456789+-=()aeiox", glyphs: "₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑᵢₒₓ" },
};

export function nativeMath(value: string): string {
  return value
    .replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)⁄($2)")
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)")
    .replace(/\\([a-zA-Z]+)\b/g, (command, name: string) => mathSymbols[name] ?? command)
    .replace(
      /([_^])(?:\{([^{}]+)\}|([a-zA-Z0-9]))/g,
      (expression, kind: "^" | "_", braced: string | undefined, single: string | undefined) => {
        const { characters, glyphs } = scriptDigits[kind];
        const script = braced ?? single ?? "";
        const positions = Array.from(script, (character) => characters.indexOf(character));
        return positions.some((index) => index < 0)
          ? expression
          : positions.map((index) => glyphs[index]).join("");
      },
    );
}

export function resolvedPosition(value: unknown, kind: "page" | "time"): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const location = Number(value);
  if (kind === "page") return Number.isSafeInteger(location) && location > 0 ? location : null;
  return Number.isFinite(location) && location >= 0 ? location : null;
}

// SVG matrices map [x, y] to [a*x + c*y, b*x + d*y] plus translation.
// Translation cancels when converting a pointer displacement.
export type DiagramMatrix = readonly [a: number, b: number, c: number, d: number];
export const diagramIdentity: DiagramMatrix = [1, 0, 0, 1];

export function composeDiagramMatrix(
  [a, b, c, d]: DiagramMatrix,
  [e, f, g, h]: DiagramMatrix,
): DiagramMatrix {
  return [a * e + c * f, b * e + d * f, a * g + c * h, b * g + d * h];
}

export function diagramTransform(value: string): { transform: string; matrix: DiagramMatrix } {
  let matrix = diagramIdentity;
  let end = 0;
  const invalid = { transform: "", matrix: diagramIdentity };
  for (const match of value.matchAll(
    /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^()]*)\)/g,
  )) {
    if (!/^[\s,]*$/.test(value.slice(end, match.index))) return invalid;
    end = match.index + match[0].length;
    const args = (match[2] ?? "").trim().split(/[ ,\t\r\n]+/);
    if (args.some((arg) => !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(arg))) return invalid;
    const [x = 0, y = x, z = 0, w = 0] = args.map(Number);
    if (args.some((arg) => Math.abs(Number(arg)) > 1e6)) return invalid;
    const radians = (x * Math.PI) / 180;
    switch (match[1]) {
      case "matrix":
        if (args.length !== 6) return invalid;
        matrix = composeDiagramMatrix(matrix, [x, y, z, w]);
        break;
      case "translate":
        if (args.length > 2) return invalid;
        break;
      case "scale":
        if (args.length > 2) return invalid;
        matrix = composeDiagramMatrix(matrix, [x, 0, 0, y]);
        break;
      case "rotate":
        if (args.length !== 1 && args.length !== 3) return invalid;
        matrix = composeDiagramMatrix(matrix, [
          Math.cos(radians),
          Math.sin(radians),
          -Math.sin(radians),
          Math.cos(radians),
        ]);
        break;
      case "skewX":
      case "skewY":
        if (args.length !== 1) return invalid;
        matrix = composeDiagramMatrix(
          matrix,
          match[1] === "skewX" ? [1, 0, Math.tan(radians), 1] : [1, Math.tan(radians), 0, 1],
        );
        break;
    }
  }
  return value.slice(end).trim() ||
    matrix.some((part) => !Number.isFinite(part) || Math.abs(part) > 1e6)
    ? invalid
    : { transform: value, matrix };
}

export function diagramDisplacement(
  [a, b, c, d]: DiagramMatrix,
  dx: number,
  dy: number,
): [number, number] | null {
  const determinant = a * d - b * c;
  return Number.isFinite(determinant) && Math.abs(determinant) > 1e-12
    ? [(d * dx - c * dy) / determinant, (a * dy - b * dx) / determinant]
    : null;
}

export const initialDiagramViewport = { zoom: 1, x: 0.5, y: 0.5 };

export function diagramViewport(zoom: number, x: number, y: number) {
  const half = 0.5 / zoom;
  const clamp = (position: number) => Math.min(1 - half, Math.max(half, position));
  return { zoom, x: clamp(x), y: clamp(y) };
}

export function diagramOpacity(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}
