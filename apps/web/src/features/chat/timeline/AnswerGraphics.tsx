import { plotTicks, type RenderNode } from "@avenire/client-runtime/answer-ui";
import { useRef, useState, type ReactNode } from "react";
import { list, num, str, type Dispatch } from "./AnswerControl";

function isPair(value: unknown): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

const format = (value: number) => Number(value.toPrecision(5)).toString();
const colors = [
  "var(--figure-lit)",
  "var(--figure-strong)",
  "var(--figure-mid)",
  "var(--figure-text)",
];

export function Chart({ node, dispatch }: { node: RenderNode; dispatch: Dispatch }) {
  const { props: p, id, type } = node;
  const map = type === "Map";
  const heat = !map && p.kind === "heatmap";
  const label =
    str(p.label) ||
    (map
      ? "Coordinate map"
      : heat
        ? "Heatmap"
        : p.kind === "scatter"
          ? "Scatter chart"
          : "Line chart");
  const xLabel = str(p.xLabel) || (map ? "Longitude" : "X");
  const yLabel = str(p.yLabel) || (map ? "Latitude" : "Y");
  const labels = list(p.labels);
  const rows = list(p.values).map(list);
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const groups = (map ? [list(p.points)] : list(p.series).map(list)).map((series, group) =>
    series.flatMap((point, index) => {
      if (!isPair(point)) return [];
      const [x, y] = map ? [point[1], point[0]] : point;
      return [{ group, index, x, y, label: map ? str(labels[index]) : "" }];
    }),
  );
  const points = groups.flat();
  const cells = rows.flatMap((row, group) =>
    row.flatMap((value, index) =>
      typeof value === "number" && Number.isFinite(value) ? [{ group, index, value }] : [],
    ),
  );
  const [selectedGroup, selectedIndex] = list(p.value);
  const selected = (group: number, index: number) =>
    group === selectedGroup && index === selectedIndex;
  const select = (group: number, index: number) => dispatch(id, [group, index]);

  if (heat ? !cells.length : !points.length) return <span>{label} · Unavailable</span>;
  const normalizer = (values: number[], min?: number, max?: number) => {
    const scale = Math.max(...values.map(Math.abs), Math.abs(min ?? 0), Math.abs(max ?? 0)) || 1;
    const lo = (min ?? Math.min(...values)) / scale;
    const hi = (max ?? Math.max(...values)) / scale;
    return (value: number) => (hi === lo ? 0.5 : (value / scale - lo) / (hi - lo));
  };
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const xDomain = map ? ([-180, 180] as const) : ([Math.min(...xs), Math.max(...xs)] as const);
  const yDomain = map ? ([-90, 90] as const) : ([Math.min(...ys), Math.max(...ys)] as const);
  const nx = normalizer(xs, ...xDomain);
  const ny = normalizer(ys, ...yDomain);
  const ticks = ([lo, hi]: readonly [number, number]) => (lo === hi ? [lo] : plotTicks(lo, hi));
  const intensity = normalizer(cells.map(({ value }) => value));
  const x = (value: number) => 44 + nx(value) * 552;
  const y = (value: number) => 224 - ny(value) * 184;
  const w = 552 / columns;
  const h = 184 / Math.max(rows.length, 1);
  const interactive = Boolean(p.onChange);
  const curve = !map && !heat && p.kind !== "scatter";
  const entries = heat
    ? cells.map(({ group, index, value }) => ({
        group,
        index,
        text: `Row ${group + 1}, column ${index + 1}: ${format(value)}`,
      }))
    : points.map(({ group, index, x, y, label: pointLabel }) => ({
        group,
        index,
        text: `${pointLabel || str(labels[group]) || (map ? `Point ${index + 1}` : `Series ${group + 1}`)}: ${xLabel} ${format(x)}, ${yLabel} ${format(y)}`,
      }));
  const descriptions = new Map(
    entries.map(({ group, index, text }) => [`${group}:${index}`, text]),
  );
  return (
    <div className="ar-chart" role="group" aria-label={label}>
      <svg
        className="ar-plot ar-chart-plot"
        viewBox="0 0 640 272"
        aria-hidden="true"
        opacity={num(p.opacity, 1)}
      >
        <text x="44" y="24">
          {heat ? str(p.yLabel) || "Row" : yLabel}
        </text>
        <text x="596" y="261" textAnchor="end">
          {heat ? str(p.xLabel) || "Column" : xLabel}
        </text>
        <path d="M44 40V224H596" fill="none" stroke="var(--figure-mid)" />
        {!heat &&
          ticks(xDomain).map((value) => (
            <g key={value}>
              <line x1={x(value)} x2={x(value)} y1="40" y2="224" />
              <text x={x(value)} y="242" textAnchor="middle">
                {format(value)}
              </text>
            </g>
          ))}
        {!heat &&
          ticks(yDomain).map((value) => (
            <g key={value}>
              <line x1="44" x2="596" y1={y(value)} y2={y(value)} />
              <text x="39" y={y(value) + 4} textAnchor="end">
                {format(value)}
              </text>
            </g>
          ))}
        {curve &&
          groups.map((series, index) => (
            <polyline
              key={index}
              points={series.map((point) => `${x(point.x)},${y(point.y)}`).join(" ")}
              fill="none"
              stroke={colors[index % colors.length]}
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        {heat
          ? cells.map(({ group, index, value }) => (
              <rect
                key={`${group}:${index}`}
                x={44 + index * w}
                y={40 + group * h}
                width={w}
                height={h}
                className={interactive ? "ar-chart-target" : undefined}
                fill="var(--figure-lit)"
                fillOpacity={0.15 + 0.85 * intensity(value)}
                stroke={selected(group, index) ? "var(--figure-strong)" : "var(--background)"}
                strokeWidth={selected(group, index) ? 3 : 1}
                onClick={interactive ? () => select(group, index) : undefined}
              >
                <title>{descriptions.get(`${group}:${index}`)}</title>
              </rect>
            ))
          : points.map(({ group, index, x: px, y: py, label: pointLabel }) => (
              <g
                key={`${group}:${index}`}
                className={interactive ? "ar-chart-target" : undefined}
                onClick={interactive ? () => select(group, index) : undefined}
              >
                {interactive && <circle cx={x(px)} cy={y(py)} r="12" fill="transparent" />}
                <circle
                  cx={x(px)}
                  cy={y(py)}
                  r={selected(group, index) ? 7 : 4}
                  fill={colors[group % colors.length]}
                  stroke={selected(group, index) ? "var(--figure-strong)" : "none"}
                />
                {pointLabel && (
                  <text x={x(px) + 7} y={y(py) - 7}>
                    {pointLabel}
                  </text>
                )}
                <title>{descriptions.get(`${group}:${index}`)}</title>
              </g>
            ))}
      </svg>
      {curve && labels.length > 0 && (
        <ul className="ar-legend">
          {labels.map((name, index) => (
            <li key={index}>
              <span style={{ background: colors[index % colors.length] }} />
              {str(name)}
            </li>
          ))}
        </ul>
      )}
      <details>
        <summary>{interactive ? "Select a data point" : "View data"}</summary>
        <ul className="ar-chart-data">
          {entries.map(({ group, index, text }) => (
            <li key={`${group}:${index}`}>
              {interactive ? (
                <button
                  type="button"
                  aria-pressed={selected(group, index)}
                  onClick={() => select(group, index)}
                >
                  {text}
                </button>
              ) : (
                text
              )}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function Diagram({ p, children }: { p: RenderNode["props"]; children: ReactNode }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<[number, number]>([0.5, 0.5]);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    pan: [number, number];
    matrix: DOMMatrix;
  } | null>(null);
  const width = Math.max(1, num(p.width, 600));
  const height = Math.max(1, num(p.height, 240));
  const zoomable = p.zoomable === true;
  const scale = zoomable ? zoom : 1;
  const canPan = scale > 1;
  const viewportWidth = width / scale;
  const viewportHeight = height / scale;
  const panWidth = width - viewportWidth;
  const panHeight = height - viewportHeight;
  const label = str(p.label) || "Diagram";
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const changeZoom = (next: number) => {
    drag.current = null;
    setZoom(next);
    if (next === 1) setPan([0.5, 0.5]);
  };
  return (
    <div className="ar-diagram" role="group" aria-label={label}>
      <svg
        className={canPan ? "ar-diagram-pan" : undefined}
        viewBox={`${panWidth * pan[0]} ${panHeight * pan[1]} ${viewportWidth} ${viewportHeight}`}
        aria-label={label}
        aria-description={canPan ? "Use arrow keys to pan the diagram." : undefined}
        tabIndex={canPan ? 0 : undefined}
        opacity={num(p.opacity, 1)}
        stroke="currentColor"
        fill="none"
        onKeyDown={
          canPan
            ? (event) => {
                if (event.target !== event.currentTarget) return;
                let x = 0;
                let y = 0;
                switch (event.key) {
                  case "ArrowLeft":
                    x = -1;
                    break;
                  case "ArrowRight":
                    x = 1;
                    break;
                  case "ArrowUp":
                    y = -1;
                    break;
                  case "ArrowDown":
                    y = 1;
                    break;
                  default:
                    return;
                }
                event.preventDefault();
                setPan(([left, top]) => [
                  clamp(left + (x * viewportWidth) / (8 * panWidth)),
                  clamp(top + (y * viewportHeight) / (8 * panHeight)),
                ]);
              }
            : undefined
        }
        onPointerDown={
          canPan
            ? (event) => {
                if (event.button !== 0 || event.target !== event.currentTarget) return;
                const matrix = event.currentTarget.getScreenCTM()?.inverse();
                if (!matrix) return;
                const start = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
                if (!Number.isFinite(start.x) || !Number.isFinite(start.y)) return;
                drag.current = { id: event.pointerId, x: start.x, y: start.y, pan, matrix };
                event.currentTarget.setPointerCapture(event.pointerId);
              }
            : undefined
        }
        onPointerMove={
          canPan
            ? (event) => {
                const start = drag.current;
                if (!start || event.pointerId !== start.id) return;
                const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
                  start.matrix,
                );
                if (Number.isFinite(point.x) && Number.isFinite(point.y))
                  setPan([
                    clamp(start.pan[0] + (start.x - point.x) / panWidth),
                    clamp(start.pan[1] + (start.y - point.y) / panHeight),
                  ]);
              }
            : undefined
        }
        onLostPointerCapture={(event) => {
          if (event.pointerId === drag.current?.id) drag.current = null;
        }}
      >
        <title>{label}</title>
        {children}
      </svg>
      {p.zoomable === true && (
        <div className="ar-options" role="group" aria-label="Diagram zoom">
          <button
            type="button"
            aria-label="Zoom out"
            disabled={scale === 1}
            onClick={() => changeZoom(zoom - 0.5)}
          >
            −
          </button>
          <output>{scale * 100}%</output>
          <button
            type="button"
            aria-label="Zoom in"
            disabled={scale === 4}
            onClick={() => changeZoom(zoom + 0.5)}
          >
            +
          </button>
          <button type="button" disabled={scale === 1} onClick={() => changeZoom(1)}>
            Reset zoom
          </button>
        </div>
      )}
    </div>
  );
}

export function Point({ node, dispatch }: { node: RenderNode; dispatch: Dispatch }) {
  const { props: p, id } = node;
  const x = num(p.x);
  const y = num(p.y);
  const label = str(p.label) || "Point";
  const interactive = Boolean(p.onChange);
  return (
    <g
      opacity={num(p.opacity, 1)}
      className={interactive ? "ar-drag-point" : undefined}
      tabIndex={interactive ? 0 : undefined}
      role={interactive ? "group" : undefined}
      aria-label={`${label}, x ${format(x)}, y ${format(y)}`}
      onPointerDown={
        interactive
          ? (event) => {
              if (event.button === 0) event.currentTarget.setPointerCapture(event.pointerId);
            }
          : undefined
      }
      onPointerMove={
        interactive
          ? (event) => {
              const target = event.currentTarget;
              if (!target.hasPointerCapture(event.pointerId)) return;
              const matrix = target.getScreenCTM();
              if (!matrix) return;
              const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
                matrix.inverse(),
              );
              if (Number.isFinite(point.x) && Number.isFinite(point.y))
                dispatch(id, [point.x, point.y]);
            }
          : undefined
      }
      onKeyDown={
        interactive
          ? (event) => {
              const step = Math.max(0, num(p.step, 1)) || 1;
              let next: [number, number];
              switch (event.key) {
                case "ArrowLeft":
                  next = [x - step, y];
                  break;
                case "ArrowRight":
                  next = [x + step, y];
                  break;
                case "ArrowUp":
                  next = [x, y - step];
                  break;
                case "ArrowDown":
                  next = [x, y + step];
                  break;
                default:
                  return;
              }
              event.preventDefault();
              dispatch(id, next);
            }
          : undefined
      }
    >
      {interactive && <circle cx={x} cy={y} r="15" fill="transparent" stroke="none" />}
      <circle cx={x} cy={y} r={Math.max(1, num(p.r, 5))} fill="var(--figure-lit)" />
      <title>
        {label}
        {interactive ? " · Drag or use arrow keys" : ""}
      </title>
    </g>
  );
}
