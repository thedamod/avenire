"use client";
import {
  AnswerSession,
  startPlayback,
  plotTicks,
  type AnswerSessions,
  type RenderNode,
} from "@avenire/client-runtime/answer-ui";
import type { AnswerUI } from "@avenire/contracts";
import {
  createContext,
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useState,
  useContext,
  useId,
  useSyncExternalStore,
  useMemo,
} from "react";
import { citationHref, citationLabel } from "../logic/citations";
import { CitationContext } from "../markdown/Markdown";
import { AnswerControl, SliderOutput, list, num, str, type Dispatch } from "./AnswerControl";
import { Chart, Diagram, Point } from "./AnswerGraphics";
import { AnswerMedia, AnswerMarkdown, resolvedCitation } from "./AnswerContent";
import "./answer-region.css";

export const AnswerActionContext = createContext<((action: string, value: string) => void) | null>(
  null,
);

const tick = (n: number) => Number(n.toPrecision(3)).toString();

export function AnswerRegion({
  data,
  id,
  sessions,
  messageId,
}: {
  data: AnswerUI;
  id: string;
  messageId?: string;
  sessions?: AnswerSessions | undefined;
}) {
  const session = useMemo(
    () => sessions?.forRegion(messageId ?? id, id, data.stateGroup) ?? new AnswerSession(),
    [sessions, messageId, id, data.stateGroup],
  );
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const nodes = session.render(data);
  const dispatch = useCallback<Dispatch>(
    (key, value) => {
      session.dispatch(key, value);
    },
    [session],
  );
  if (!nodes?.length)
    return (
      <p className="text-sm text-foreground-soft">
        {str(data.fallback) || "This figure is unavailable."}
      </p>
    );
  return (
    <figure className="answer-region" aria-label={data.label}>
      {nodes.map((node) => (
        <Element key={node.id} node={node} dispatch={dispatch} />
      ))}
    </figure>
  );
}

const Element = memo(function Element({
  node,
  dispatch,
}: {
  node: RenderNode;
  dispatch: Dispatch;
}) {
  const { type, props: p, children, id } = node;
  const label = str(p.label);
  const value = str(p.value);
  const nested = children.map((child) => (
    <Element key={child.id} node={child} dispatch={dispatch} />
  ));
  switch (type) {
    case "Stack":
    case "Row":
      return <div className={type === "Row" ? "ar-row" : "ar-stack"}>{nested}</div>;
    case "For":
      return nested;
    case "Grid":
      return (
        <div
          className="ar-grid"
          style={{
            gridTemplateColumns: `repeat(${Math.max(1, Math.min(6, Math.floor(num(p.columns, 2))))}, minmax(0, 1fr))`,
          }}
        >
          {nested}
        </div>
      );
    case "Box":
      return <div className="ar-box">{nested}</div>;
    case "Overlay":
      return <div className="ar-overlay">{nested}</div>;
    case "Disclosure":
    case "Hint":
      return (
        <details>
          <summary>{label || (type === "Hint" ? "Hint" : "Details")}</summary>
          {value}
          {nested}
        </details>
      );
    case "RichText":
    case "Math":
      return <AnswerMarkdown text={value} math={type === "Math"} />;
    case "Badge":
      return <span className="ar-badge">{value}</span>;
    case "Highlight":
      return (
        <mark>
          {value}
          {nested}
        </mark>
      );
    case "Input":
    case "NumberInput":
    case "Stepper":
    case "Range":
    case "Select":
      return <AnswerControl node={node} dispatch={dispatch} />;
    case "Chart":
    case "Map":
      return <Chart node={node} dispatch={dispatch} />;
    case "Action":
      return <Action node={node} />;
    case "Image":
    case "Audio":
      return <AnswerMedia node={node} />;
    case "Gallery":
      return (
        <div className="ar-gallery" role="group" aria-label={label || "Gallery"}>
          {nested}
        </div>
      );
    case "Divider":
      return <hr />;
    case "Text":
      return (
        <span>
          {value}
          {nested}
        </span>
      );
    case "Metric":
      return (
        <div className="ar-metric">
          <span>{label}</span>
          <strong>
            {value} {str(p.unit)}
          </strong>
        </div>
      );
    case "Slider":
      return (
        <label className="ar-slider">
          <span>{label}</span>
          <input
            type="range"
            aria-label={label}
            min={num(p.min)}
            max={num(p.max, 100)}
            step={num(p.step, 1)}
            value={num(p.value)}
            disabled={!p.onChange}
            onChange={(event) => dispatch(id, event.currentTarget.valueAsNumber)}
          />
          <SliderOutput value={value} props={p} />
        </label>
      );
    case "Toggle":
    case "Checkbox":
      return (
        <label className="ar-toggle">
          <input
            type="checkbox"
            checked={p.value === true}
            disabled={!p.onChange}
            onChange={(e) => dispatch(id, e.currentTarget.checked)}
          />
          {label}
        </label>
      );
    case "Playback":
      return <Playback node={node} dispatch={dispatch} />;
    case "Button":
      return (
        <button type="button" disabled={!p.onClick} onClick={() => dispatch(id)}>
          {label}
        </button>
      );
    case "Tabs":
      return (
        <div role="group" aria-label={label} className="ar-options">
          {label && <span>{label}</span>}
          {list(p.options).map((option, i) => (
            <button
              type="button"
              disabled={!p.onChange}
              aria-pressed={p.value === i}
              key={i}
              onClick={() => dispatch(id, i)}
            >
              {str(option)}
            </button>
          ))}
        </div>
      );
    case "Table":
      return (
        <div className="ar-table">
          <table aria-label={label}>
            <thead>
              <tr>
                {list(p.headers).map((v, i) => (
                  <th key={i}>{str(v)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list(p.rows).map((r, i) => (
                <tr key={i}>
                  {list(r).map((v, j) => (
                    <td key={j}>{str(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "Plot":
      return <Plot p={p} />;
    case "Diagram":
      return <Diagram p={p}>{nested}</Diagram>;
    case "Point":
      return <Point node={node} dispatch={dispatch} />;
    case "Group":
      return (
        <g transform={str(p.transform)} opacity={num(p.opacity, 1)}>
          {nested}
        </g>
      );
    case "Circle":
      return (
        <circle
          opacity={num(p.opacity, 1)}
          cx={num(p.cx)}
          cy={num(p.cy)}
          r={Math.max(0, num(p.r))}
          fill={p.filled ? "currentColor" : "none"}
        />
      );
    case "Line":
      return (
        <line
          opacity={num(p.opacity, 1)}
          x1={num(p.x1)}
          y1={num(p.y1)}
          x2={num(p.x2)}
          y2={num(p.y2)}
        />
      );
    case "Label":
      return (
        <text
          opacity={num(p.opacity, 1)}
          x={num(p.x)}
          y={num(p.y)}
          stroke="none"
          fill="currentColor"
        >
          {value}
        </text>
      );
    case "Path":
      return <path opacity={num(p.opacity, 1)} d={str(p.d)} />;
    case "Source":
      return <Source p={p} />;
    case "BarChart": {
      const values = list(p.values).map((v) => num(v));
      const scale = Math.max(...values.map(Math.abs)) || 1;
      const low = Math.min(0, ...values) / scale;
      const span = Math.max(0, ...values) / scale - low || 1;
      return (
        <div className="ar-bars" role="group" aria-label={label}>
          {values.map((v, i) => {
            const name = str(list(p.labels)[i]);
            const bar = (
              <>
                <span>{name}</span>
                <span>
                  <span
                    style={{
                      marginLeft: ((Math.min(0, v / scale) - low) / span) * 100 + "%",
                      width: (Math.abs(v / scale) / span) * 100 + "%",
                    }}
                  />
                </span>
                <span>{tick(v)}</span>
              </>
            );
            return p.onChange ? (
              <button
                type="button"
                key={i}
                aria-pressed={p.value === i}
                onClick={() => dispatch(id, i)}
              >
                {bar}
              </button>
            ) : (
              <div key={i}>{bar}</div>
            );
          })}
        </div>
      );
    }
  }
});

function Action({ node }: { node: RenderNode }) {
  const perform = useContext(AnswerActionContext);
  const action = str(node.props.action);
  const value = node.props.value;
  if (!["ask", "save", "insert", "compare"].includes(action) || typeof value !== "string")
    return null;
  return (
    <button type="button" disabled={!perform} onClick={() => perform?.(action, value)}>
      {str(node.props.label) || action}
    </button>
  );
}

function Source({ p }: { p: RenderNode["props"] }) {
  const chunk = str(p.chunkId);
  const label = str(p.label);
  const known = useContext(CitationContext).get(chunk);
  const citation = resolvedCitation(p) ?? known;
  return citation ? (
    <a className="ruth-cite" href={citationHref(citation)}>
      {label || citationLabel(citation)}
    </a>
  ) : (
    <span role="status">
      {label || "Source"} · {p.sourceStatus === "loading" ? "Loading…" : "Unavailable"}
    </span>
  );
}

// Narrow screens use 21-unit type. Fit long exponents inside the fixed tick gutter.
const tickStyle = (value: number) => {
  const length = tick(value).length;
  return length > 6 ? { fontSize: `${6 / length}em` } : undefined;
};

function Plot({ p }: { p: RenderNode["props"] }) {
  const clip = useId();
  const points = list(p.points).filter(
    (pair): pair is [number, number] =>
      Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite),
  );
  if (!points.length) return null;
  const xs = points.map((point) => point[0]),
    ys = points.map((point) => point[1]);
  const left = num(p.xMin, Math.min(...xs)),
    right = num(p.xMax, Math.max(...xs)),
    bottom = num(p.yMin, Math.min(0, ...ys)),
    top = num(p.yMax, Math.max(...ys));
  const x = (v: number) => 48 + ((v - left) / (right - left || 1)) * 560;
  const y = (v: number) => 218 - ((v - bottom) / (top - bottom || 1)) * 178;
  if (
    !Number.isFinite(right - left) ||
    !Number.isFinite(top - bottom) ||
    points.some(([a, b]) => !Number.isFinite(x(a)) || !Number.isFinite(y(b)))
  )
    return <span>{str(p.label) || "Plot unavailable"}</span>;
  const path = points.map(([a, b]) => x(a) + "," + y(b)).join(" ");
  const peak = points.reduce((best, next) => (next[1] > best[1] ? next : best));
  const xlabel = str(p.xLabel),
    ylabel = str(p.yLabel);
  const verticalTicks = plotTicks(bottom, top);
  // Reserve the same gutters for every sample. Sizing the viewBox from the current
  // ticks moves both axes and everything below the SVG while a slider is dragged.
  const caption = str(p.label) || [ylabel, xlabel].filter(Boolean).join(" by ") || "Line plot";
  return (
    <svg
      className="ar-plot"
      viewBox="-44 -3 700 285"
      opacity={num(p.opacity, 1)}
      role="img"
      aria-label={caption}
    >
      <defs>
        <clipPath id={clip}>
          <rect x="47" y="36" width="562" height="183" />
        </clipPath>
      </defs>
      <text x="48" y="18">
        {ylabel}
      </text>
      <text x="608" y="276" textAnchor="end">
        {xlabel}
      </text>
      {plotTicks(left, right).map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1="40" y2="218" />
          <text x={x(v)} y="244" textAnchor="middle" style={tickStyle(v)}>
            {tick(v)}
          </text>
        </g>
      ))}
      {verticalTicks.map((v) => (
        <g key={v}>
          <line x1="48" x2="608" y1={y(v)} y2={y(v)} />
          <text x="37" y={y(v) + 4} textAnchor="end" style={tickStyle(v)}>
            {tick(v)}
          </text>
        </g>
      ))}
      <path d="M48 40V218H608" fill="none" stroke="var(--figure-mid)" />
      <g clipPath={`url(#${clip})`}>
        <polyline
          points={path}
          vectorEffect="non-scaling-stroke"
          strokeWidth="1.7"
          stroke="var(--figure-lit)"
          strokeLinejoin="round"
          fill="none"
        />
        {peak[0] > left && peak[0] < right && (
          <g>
            <line
              x1={x(peak[0])}
              x2={x(peak[0])}
              y1={y(peak[1])}
              y2={218}
              style={{ stroke: "var(--figure-mid)" }}
              strokeDasharray="4 4"
            />
            <circle cx={x(peak[0])} cy={y(peak[1])} r="4" fill="var(--figure-lit)" />
          </g>
        )}
      </g>
    </svg>
  );
}

function Playback({ node, dispatch }: { node: RenderNode; dispatch: Dispatch }) {
  const [playing, setPlaying] = useState(false);
  const advance = useEffectEvent(() => dispatch(node.id));
  const { intervalMs, onClick, label } = node.props;
  useEffect(() => {
    if (!playing || !onClick) return;
    const pause = () => setPlaying(false);
    const stop = startPlayback(intervalMs, advance, pause);
    const hide = () => {
      if (document.hidden) {
        stop();
        pause();
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      stop();
    };
  }, [playing, intervalMs, onClick]);
  return (
    <div className="ar-options" role="group" aria-label={str(label) || "Playback"}>
      <button type="button" disabled={!onClick} onClick={() => setPlaying(!playing)}>
        {playing ? "Pause" : "Play"}
      </button>
      <button type="button" disabled={!onClick || playing} onClick={() => dispatch(node.id)}>
        Step
      </button>
    </div>
  );
}
