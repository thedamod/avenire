import {
  AnswerSession,
  startPlayback,
  plotTicks,
  sliderReading,
  type AnswerSessions,
  type RenderNode,
} from "@avenire/client-runtime/answer-ui";
import type { AnswerUI } from "@avenire/contracts";
import { useEffect, useEffectEvent, useId, useSyncExternalStore, useMemo, useState } from "react";
import { AppState, ScrollView, Switch, View, type GestureResponderEvent } from "react-native";
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Line,
  Path,
  Polyline,
  Rect,
  Text as SvgText,
} from "react-native-svg";
import { Pressable, Text } from "../../../ui";
import { AssistantMessage } from "./AssistantMessage";
import { citationLabel, type Citation, type CitationMap } from "./citations";

interface RegionProps {
  id: string;
  data: AnswerUI;
  messageId?: string;
  sessions?: AnswerSessions | undefined;
  citations: CitationMap;
  onCitation: (citation: Citation) => void;
}

type AnswerContext = Pick<RegionProps, "citations" | "onCitation"> & {
  dispatch: (id: string, value?: number | boolean | string) => void;
};

const str = (value: unknown, fallback = "") =>
  typeof value === "string" || typeof value === "number" ? String(value) : fallback;

const num = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const items = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const figureColors = {
  card: "#131313",
  text: "#a3a3a3",
  strong: "#e6e6e6",
  mid: "#6a6a6a",
  faint: "#2a2a2a",
  face: "#1b1b1b",
  selected: "#262626",
  lit: "#ffffff",
};
const boundary = { borderWidth: 0.6, borderColor: figureColors.mid };
const control = {
  ...boundary,
  borderColor: "#3e3e3e",
  backgroundColor: figureColors.face,
  alignSelf: "flex-start" as const,
  minHeight: 44,
  paddingHorizontal: 12,
  justifyContent: "center" as const,
};

export function AnswerRegion({
  id,
  data,
  sessions,
  messageId,
  citations,
  onCitation,
}: RegionProps) {
  const session = useMemo(
    () => sessions?.forRegion(messageId ?? id, id, data.stateGroup) ?? new AnswerSession(),
    [sessions, messageId, id, data.stateGroup],
  );
  useSyncExternalStore(session.subscribe, session.getVersion, session.getVersion);
  const nodes = session.render(data);
  const dispatch: AnswerContext["dispatch"] = (nodeId, value) => {
    session.dispatch(nodeId, value);
  };
  if (!nodes || nodes.length === 0) {
    return (
      <AssistantMessage
        text={str(data?.fallback, "This interactive answer is unavailable.")}
        citations={citations}
        onCitation={onCitation}
      />
    );
  }
  return (
    <View style={{ gap: 16 }} accessibilityLabel={data.label}>
      <Nodes nodes={nodes} context={{ citations, onCitation, dispatch }} />
    </View>
  );
}

function Nodes({ nodes, context }: { nodes: readonly RenderNode[]; context: AnswerContext }) {
  return nodes.map((node) => <NativeNode key={node.id} node={node} context={context} />);
}

function NativeNode({ node, context }: { node: RenderNode; context: AnswerContext }) {
  const { props, id, children, type } = node;
  const label = str(props.label);
  switch (type) {
    case "Stack":
    case "Row":
      return (
        <View
          style={{
            columnGap: 15,
            rowGap: 10,
            flexDirection: type === "Row" ? "row" : "column",
            flexWrap: type === "Row" ? "wrap" : "nowrap",
          }}
        >
          <Nodes nodes={children} context={context} />
        </View>
      );
    case "Text":
      return children.length > 0 ? (
        <View>
          {str(props.value) ? <Text color={figureColors.strong}>{str(props.value)}</Text> : null}
          <Nodes nodes={children} context={context} />
        </View>
      ) : (
        <Text color={figureColors.strong}>{str(props.value)}</Text>
      );
    case "Metric":
      return (
        <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 9 }}>
          <Text color={figureColors.text}>{label}</Text>
          <Text variant="mono" color={figureColors.strong} style={{ fontSize: 13 }}>
            {[str(props.value), str(props.unit)].filter(Boolean).join(" ")}
          </Text>
        </View>
      );
    case "Divider":
      return (
        <View style={{ height: 0.6, backgroundColor: figureColors.faint, alignSelf: "stretch" }} />
      );
    case "Slider":
      return (
        <Slider props={props} label={label} onChange={(value) => context.dispatch(id, value)} />
      );
    case "Toggle":
      return (
        <View
          style={{
            minHeight: 44,
            flexDirection: "row",
            gap: 8,
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text color={figureColors.strong}>{label}</Text>
          <Switch
            accessibilityLabel={label}
            disabled={props.onChange !== true}
            trackColor={{ false: figureColors.faint, true: figureColors.mid }}
            thumbColor={figureColors.lit}
            value={props.value === true}
            onValueChange={(value) => context.dispatch(id, value)}
          />
        </View>
      );
    case "Tabs":
      return (
        <View
          accessibilityRole="tablist"
          accessibilityLabel={label}
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}
        >
          {label ? (
            <Text color={figureColors.text} style={{ width: "100%" }}>
              {label}
            </Text>
          ) : null}
          {items(props.options).map((option, index) => (
            <Pressable
              key={index}
              accessibilityRole="tab"
              disabled={props.onChange !== true}
              accessibilityState={{ selected: props.value === index }}
              style={[
                control,
                props.value === index && {
                  borderColor: figureColors.strong,
                  backgroundColor: figureColors.selected,
                },
              ]}
              onPress={() => context.dispatch(id, index)}
            >
              <Text color={figureColors.strong}>{str(option)}</Text>
            </Pressable>
          ))}
        </View>
      );
    case "Playback":
      return <Playback node={node} dispatch={context.dispatch} />;
    case "Button":
      return (
        <Pressable
          style={control}
          accessibilityRole="button"
          disabled={props.onClick !== true}
          onPress={() => context.dispatch(id)}
        >
          <Text color={figureColors.strong}>{label}</Text>
        </Pressable>
      );
    case "Source": {
      const chunkId = str(props.chunkId);
      const fileId = str(props.resolvedFileId);
      const page = Number(str(props.resolvedPage));
      const citation =
        context.citations.get(chunkId) ??
        (props.sourceStatus === "resolved" && chunkId && fileId
          ? {
              chunkId,
              fileId,
              title: str(props.resolvedTitle, "Source"),
              page: Number.isSafeInteger(page) && page > 0 ? page : null,
              startSec: null,
              slide: null,
            }
          : undefined);
      return citation ? (
        <Pressable
          style={control}
          accessibilityRole="link"
          onPress={() => context.onCitation(citation)}
        >
          <Text color="accent-text">{label || citationLabel(citation)}</Text>
        </Pressable>
      ) : (
        <Text color={figureColors.text} variant="meta" accessibilityLiveRegion="polite">
          {props.sourceStatus === "loading"
            ? `${label || "Source"} · Loading…`
            : props.sourceStatus === "missing"
              ? `${label || "Source"} · Unavailable`
              : label || "Source unavailable"}
        </Text>
      );
    }
    case "Plot":
      return <Plot props={props} />;
    case "BarChart":
      return <BarChart props={props} onSelect={(index) => context.dispatch(id, index)} />;
    case "Diagram": {
      const width = Math.max(1, coordinate(props.width, 600));
      const height = Math.max(1, coordinate(props.height, 240));
      return (
        <View accessible accessibilityRole="image" accessibilityLabel={label || "Diagram"}>
          <Svg width="100%" height={Math.min(height, 320)} viewBox={`0 0 ${width} ${height}`}>
            {children.map((child) => (
              <DiagramShape key={child.id} node={child} />
            ))}
          </Svg>
        </View>
      );
    }
    case "Table":
      return <Table props={props} />;
    default:
      return null;
  }
}

function Slider({
  props,
  label,
  onChange,
}: {
  props: RenderNode["props"];
  label: string;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);
  const min = num(props.min);
  const max = Math.max(min, num(props.max, 100));
  const step = num(props.step, 1) > 0 ? num(props.step, 1) : 1;
  const enabled = props.onChange === true && max > min && Number.isFinite(max - min);
  const clamp = (candidate: number) => Math.min(max, Math.max(min, candidate));
  const value = clamp(num(props.value, min));
  const fraction = Number.isFinite(max - min) && max > min ? (value - min) / (max - min) : 0;
  const unit = str(props.unit);
  const trackWidth = Math.max(0, width - 20);
  const update = (event: GestureResponderEvent) => {
    if (!enabled || trackWidth === 0) return;
    const raw = min + ((event.nativeEvent.locationX - 10) / trackWidth) * (max - min);
    onChange(clamp(Number((min + Math.round((raw - min) / step) * step).toPrecision(12))));
  };
  return (
    <View style={{ minWidth: 140, flexGrow: 1 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <Text color={figureColors.strong}>{label}</Text>
        <Text variant="mono" color={figureColors.strong} style={{ fontSize: 13 }}>
          {sliderReading(String(value), unit)}
        </Text>
      </View>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value, text: `${value} ${unit}`.trim() }}
        accessibilityState={{ disabled: !enabled }}
        accessibilityActions={enabled ? [{ name: "increment" }, { name: "decrement" }] : []}
        onAccessibilityAction={({ nativeEvent }) =>
          enabled &&
          onChange(
            clamp(
              Number(
                (value + (nativeEvent.actionName === "increment" ? step : -step)).toPrecision(12),
              ),
            ),
          )
        }
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        onStartShouldSetResponder={() => enabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={update}
        onResponderMove={update}
        style={{ minHeight: 44, justifyContent: "center", opacity: enabled ? 1 : 0.6 }}
      >
        <View
          pointerEvents="none"
          style={{ height: 2, backgroundColor: figureColors.mid, marginHorizontal: 10 }}
        >
          <View
            style={{
              position: "absolute",
              left: fraction * trackWidth - 8,
              top: -7,
              width: 16,
              height: 16,
              borderWidth: 2,
              borderColor: figureColors.card,
              borderRadius: 8,
              backgroundColor: figureColors.lit,
            }}
          />
        </View>
      </View>
    </View>
  );
}

const coordinate = (value: unknown, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e6 ? value : fallback;

const tick = (value: number) => Number(value.toPrecision(3)).toString();
const axisText = { fill: figureColors.text, fontSize: 10, fontFamily: "GeistMono" };

function Plot({ props }: { props: RenderNode["props"] }) {
  const clip = useId();
  const points = items(props.points).filter(
    (point): point is [number, number] =>
      Array.isArray(point) &&
      point.length === 2 &&
      point.every(
        (value) => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= 1e16,
      ),
  );
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const xMin = num(props.xMin, Math.min(...xs));
  const yMin = num(props.yMin, Math.min(0, ...ys));
  const xMax = num(props.xMax, Math.max(...xs));
  const yMax = num(props.yMax, Math.max(...ys));
  const xSpan = xMax - xMin || 1;
  const ySpan = yMax - yMin || 1;
  if (!Number.isFinite(xSpan) || !Number.isFinite(ySpan) || xSpan <= 0 || ySpan <= 0) return null;
  const x = (value: number) => 44 + 260 * Math.max(-3, Math.min(4, (value - xMin) / xSpan));
  const y = (value: number) => 184 - 153 * Math.max(-3, Math.min(4, (value - yMin) / ySpan));
  const line = points.map(([a, b]) => `${x(a)},${y(b)}`).join(" ");
  const [peakX, peakY] = points.reduce((best, next) => (next[1] > best[1] ? next : best));
  const xLabel = str(props.xLabel);
  const yLabel = str(props.yLabel);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        str(props.label) || [yLabel, xLabel].filter(Boolean).join(" by ") || "Line plot"
      }
      style={{ width: "100%" }}
    >
      <Svg width="100%" height={228} viewBox="0 0 320 228">
        <Defs>
          <ClipPath id={clip}>
            <Rect x={43} y={28} width={262} height={157} />
          </ClipPath>
        </Defs>
        <SvgText x={44} y={16} {...axisText}>
          {yLabel}
        </SvgText>
        <SvgText x={304} y={220} textAnchor="end" {...axisText}>
          {xLabel}
        </SvgText>
        {plotTicks(xMin, xMax).map((v) => (
          <G key={v}>
            <Line
              x1={x(v)}
              x2={x(v)}
              y1={31}
              y2={184}
              stroke={figureColors.faint}
              strokeWidth={0.6}
            />
            <SvgText x={x(v)} y={201} textAnchor="middle" {...axisText}>
              {tick(v)}
            </SvgText>
          </G>
        ))}
        {plotTicks(yMin, yMax).map((v) => (
          <G key={v}>
            <Line
              x1={44}
              x2={304}
              y1={y(v)}
              y2={y(v)}
              stroke={figureColors.faint}
              strokeWidth={0.6}
            />
            <SvgText x={37} y={y(v) + 3} textAnchor="end" {...axisText}>
              {tick(v)}
            </SvgText>
          </G>
        ))}
        <Path d="M44 31V184H304" fill="none" stroke={figureColors.mid} strokeWidth={0.8} />
        <G clipPath={`url(#${clip})`}>
          <Polyline
            points={line}
            fill="none"
            stroke={figureColors.lit}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {peakX > xMin && peakX < xMax ? (
            <>
              <Line
                x1={x(peakX)}
                x2={x(peakX)}
                y1={y(peakY)}
                y2={184}
                stroke={figureColors.mid}
                strokeDasharray="3 3"
              />
              <Circle cx={x(peakX)} cy={y(peakY)} r={3} fill={figureColors.lit} />
            </>
          ) : null}
        </G>
      </Svg>
    </View>
  );
}

function BarChart({
  props,
  onSelect,
}: {
  props: RenderNode["props"];
  onSelect: (index: number) => void;
}) {
  const values = items(props.values).map((value) => num(value));
  const labels = items(props.labels).map((label) => str(label));
  const scale = Math.max(...values.map(Math.abs)) || 1;
  const min = Math.min(0, ...values) / scale;
  const max = Math.max(0, ...values) / scale;
  const position = (value: number) => ((value / scale - min) / (max - min || 1)) * 100;
  const zero = position(0);
  return (
    <View accessibilityLabel={str(props.label) || "Bar chart"} style={{ width: "100%", gap: 8 }}>
      {values.map((value, index) => {
        const end = position(value);
        const label = labels[index] ?? "";
        const selected = props.value === index;
        const description = `${label} ${value}`.trim();
        const row = { flexDirection: "row" as const, gap: 8, alignItems: "center" as const };
        const bar = (
          <>
            <Text color={figureColors.text} numberOfLines={2} style={{ width: "24%" }}>
              {label}
            </Text>
            <View style={{ flex: 1, height: 16, justifyContent: "center" }}>
              <View
                style={{
                  position: "absolute",
                  width: 0.6,
                  height: 16,
                  backgroundColor: figureColors.mid,
                  left: `${zero}%`,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  height: 10,
                  left: `${Math.min(zero, end)}%`,
                  width: `${Math.abs(end - zero)}%`,
                  backgroundColor: figureColors.strong,
                }}
              />
            </View>
            <Text
              variant="mono"
              color={figureColors.strong}
              style={{ minWidth: 44, textAlign: "right" }}
            >
              {tick(value)}
            </Text>
          </>
        );
        return props.onChange ? (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={description}
            accessibilityState={{ selected }}
            onPress={() => onSelect(index)}
            style={[
              row,
              {
                minHeight: 44,
                paddingHorizontal: 8,
                backgroundColor: selected ? figureColors.selected : "transparent",
              },
            ]}
          >
            {bar}
          </Pressable>
        ) : (
          <View key={index} accessible accessibilityLabel={description} style={row}>
            {bar}
          </View>
        );
      })}
    </View>
  );
}

const pathArity: Readonly<Record<string, number>> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};

function diagramPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 4096) return undefined;
  const tokens = value.match(/[a-df-z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[^\s,]/gi) ?? [];
  if (tokens[0]?.toUpperCase() !== "M") return undefined;
  const normalized: string[] = [];
  for (let index = 0; index < tokens.length;) {
    const command = tokens[index++]!;
    const kind = command.toUpperCase();
    if (!Object.hasOwn(pathArity, kind)) return undefined;
    const arity = pathArity[kind]!;
    normalized.push(command);
    if (arity === 0) continue;
    do {
      const args = tokens.slice(index, index + arity).map(Number);
      if (args.length !== arity || args.some((arg) => !Number.isFinite(arg) || Math.abs(arg) > 1e6))
        return undefined;
      if (
        kind === "A" &&
        (args[0]! < 0 || args[1]! < 0 || ![0, 1].includes(args[3]!) || ![0, 1].includes(args[4]!))
      )
        return undefined;
      normalized.push(...args.map((arg) => String(arg)));
      index += arity;
    } while (index < tokens.length && !/^[a-z]$/i.test(tokens[index]!));
  }
  return normalized.join(" ");
}

function DiagramShape({ node: { type, props } }: { node: RenderNode }) {
  switch (type) {
    case "Circle":
      return (
        <Circle
          cx={coordinate(props.cx)}
          cy={coordinate(props.cy)}
          r={Math.max(0, coordinate(props.r))}
          fill={props.filled === true ? figureColors.strong : "none"}
          stroke={figureColors.strong}
        />
      );
    case "Line":
      return (
        <Line
          x1={coordinate(props.x1)}
          y1={coordinate(props.y1)}
          x2={coordinate(props.x2)}
          y2={coordinate(props.y2)}
          stroke={figureColors.strong}
        />
      );
    case "Path": {
      const path = diagramPath(props.d);
      return path ? <Path d={path} fill="none" stroke={figureColors.strong} /> : null;
    }
    case "Label":
      return (
        <SvgText x={coordinate(props.x)} y={coordinate(props.y)} {...axisText}>
          {str(props.value)}
        </SvgText>
      );
    default:
      return null;
  }
}

function Table({ props }: { props: RenderNode["props"] }) {
  const headers = items(props.headers);
  return (
    <ScrollView horizontal style={boundary}>
      <View>
        {[headers, ...items(props.rows).map(items)].map((row, index) => (
          <View
            key={index}
            style={{
              flexDirection: "row",
              borderBottomWidth: 0.6,
              borderColor: figureColors.faint,
            }}
          >
            {row.map((cell, column) => (
              <Text
                key={column}
                accessibilityRole={index === 0 ? "header" : "text"}
                style={{ width: 112, padding: 8 }}
              >
                {str(cell)}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Playback({ node, dispatch }: { node: RenderNode; dispatch: AnswerContext["dispatch"] }) {
  const [playing, setPlaying] = useState(false);
  const advance = useEffectEvent(() => dispatch(node.id));
  const { intervalMs, onClick, label } = node.props;
  useEffect(() => {
    if (!playing || !onClick) return;
    const pause = () => setPlaying(false);
    const stop = startPlayback(intervalMs, advance, pause);
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        stop();
        pause();
      }
    });
    return () => {
      listener.remove();
      stop();
    };
  }, [playing, intervalMs, onClick]);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Pressable
        style={control}
        accessibilityRole="button"
        accessibilityLabel={`${playing ? "Pause" : "Play"} ${str(label)}`}
        disabled={!onClick}
        onPress={() => setPlaying(!playing)}
      >
        <Text color={figureColors.strong}>{playing ? "Pause" : "Play"}</Text>
      </Pressable>
      <Pressable
        style={control}
        accessibilityRole="button"
        accessibilityLabel={`Step ${str(label)}`}
        disabled={!onClick || playing}
        onPress={() => dispatch(node.id)}
      >
        <Text color={figureColors.strong}>Step</Text>
      </Pressable>
    </View>
  );
}
