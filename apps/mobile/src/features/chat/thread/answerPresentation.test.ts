import { describe, expect, it } from "vite-plus/test";
import {
  composeDiagramMatrix,
  diagramDisplacement,
  diagramOpacity,
  diagramViewport,
  initialDiagramViewport,
  diagramTransform,
  nativeMath,
  resolvedPosition,
} from "./answerPresentation";

describe("native answer presentation", () => {
  it("presents common math notation and preserves unsupported expressions", () => {
    expect(nativeMath(String.raw`\frac{\pi r^2}{x_1} \approx \sqrt{2}`)).toBe("(π r²)⁄(x₁) ≈ √(2)");
    expect(nativeMath(String.raw`\custom{x}^{abc}`)).toBe(String.raw`\custom{x}^{abc}`);
  });

  it("accepts page numbers and timestamps from resolved citations", () => {
    expect(resolvedPosition("2", "page")).toBe(2);
    expect(resolvedPosition(2.5, "page")).toBeNull();
    expect(resolvedPosition("0", "time")).toBe(0);
    expect(resolvedPosition(" ", "time")).toBeNull();
    expect(resolvedPosition(-1, "time")).toBeNull();
  });

  it("converts pointer displacement through nested groups", () => {
    const outer = diagramTransform("translate(20, 30) rotate(90)");
    const inner = diagramTransform("scale(2, 3)");
    const offset = diagramDisplacement(composeDiagramMatrix(outer.matrix, inner.matrix), -15, 8);
    expect(offset?.[0]).toBeCloseTo(4);
    expect(offset?.[1]).toBeCloseTo(5);
    expect(diagramTransform("scale(NaN)").transform).toBe("");
    expect(diagramDisplacement(diagramTransform("scale(0)").matrix, 1, 1)).toBeNull();
  });

  it("keeps the zoomed viewport inside the diagram and recenters at full size", () => {
    expect(diagramViewport(2, 0, 1)).toEqual({ zoom: 2, x: 0.25, y: 0.75 });
    expect(diagramViewport(4, 0.375, 0.625)).toEqual({ zoom: 4, x: 0.375, y: 0.625 });
    expect(diagramViewport(1, 0.25, 0.75)).toEqual(initialDiagramViewport);
  });

  it("preserves fractional and zero SVG opacity", () => {
    expect(diagramOpacity(0.18)).toBe(0.18);
    expect(diagramOpacity(0)).toBe(0);
    expect(diagramOpacity(-1)).toBe(0);
    expect(diagramOpacity(2)).toBe(1);
    expect(diagramOpacity(undefined)).toBe(1);
  });
});
