import {
  AnswerSession,
  startPlayback,
  plotTicks,
  sliderReading,
  type AnswerSessions,
  type RenderNode,
} from "@avenire/client-runtime/answer-ui";
import type { AnswerUI } from "@avenire/contracts";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AppState,
  ScrollView,
  Switch,
  TextInput,
  View,
  type GestureResponderEvent,
} from "react-native";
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
import {
  composeDiagramMatrix,
  diagramDisplacement,
  diagramIdentity,
  diagramOpacity,
  diagramViewport,
  initialDiagramViewport,
  diagramTransform,
  nativeMath,
  resolvedPosition,
  type DiagramMatrix,
} from "./answerPresentation";
import { AnswerMedia, AnswerRichText } from "./AnswerMedia";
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

export const AnswerActionContext = createContext<((action: string, value: string) => void) | null>(
  null,
);

type AnswerContext = Pick<RegionProps, "citations" | "onCitation"> & {
  dispatch: (id: string, value?: number | boolean | string | number[]) => void;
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
  const dispatch = useCallback<AnswerContext["dispatch"]>(
    (nodeId, value) => {
      session.dispatch(nodeId, value);
    },
    [session],
  );
  const context = useMemo(
    () => ({ citations, onCitation, dispatch }),
    [citations, onCitation, dispatch],
  );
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
      <Nodes nodes={nodes} context={context} />
    </View>
  );
}

function Nodes({ nodes, context }: { nodes: readonly RenderNode[]; context: AnswerContext }) {
  return nodes.map((node) => <NativeNode key={node.id} node={node} context={context} />);
}

const NativeNode = memo(function NativeNode({
  node,
  context,
}: {
  node: RenderNode;
  context: AnswerContext;
}) {
  const { props, id, children, type } = node;
  const label = str(props.label);
  switch (type) {
    case "Grid": {
      const columns = Math.max(1, Math.min(6, Math.round(num(props.columns, 2))));
      return (
        <View style={{ gap: 8 }}>
          {Array.from({ length: Math.ceil(children.length / columns) }, (_, row) => (
            <View key={row} style={{ flexDirection: "row", gap: 8 }}>
              {Array.from({ length: columns }, (_, column) => {
                const child = children[row * columns + column];
                return (
                  <View key={child?.id ?? column} style={{ flex: 1, minWidth: 0 }}>
                    {child ? <NativeNode node={child} context={context} /> : null}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      );
    }
    case "Box":
      return (
        <View style={{ ...boundary, padding: 12, gap: 8 }}>
          <Nodes nodes={children} context={context} />
        </View>
      );
    case "Overlay":
      return (
        <View>
          {children.map((child, index) => (
            <View
              key={child.id}
              pointerEvents={index ? "box-none" : "auto"}
              style={
                index ? { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } : undefined
              }
            >
              <NativeNode node={child} context={context} />
            </View>
          ))}
        </View>
      );
    case "Hint":
    case "Disclosure":
      return <Disclosure node={node} context={context} />;
    case "RichText":
      return <AnswerRichText value={str(props.value)} />;
    case "Math":
      return (
        <Text variant="mono" accessibilityLabel={label || str(props.value)}>
          {nativeMath(str(props.value))}
        </Text>
      );
    case "Badge":
    case "Highlight":
      return (
        <Text
          color={figureColors.strong}
          style={{
            alignSelf: "flex-start",
            paddingHorizontal: 8,
            paddingVertical: 4,
            backgroundColor: figureColors.selected,
            borderRadius: type === "Badge" ? 16 : 3,
          }}
        >
          {str(props.value)}
        </Text>
      );
    case "Input":
    case "NumberInput":
      return <Input node={node} onChange={(value) => context.dispatch(id, value)} />;
    case "Stepper":
      return <Stepper props={props} onChange={(value) => context.dispatch(id, value)} />;
    case "Range": {
      const [low, high] = items(props.value);
      const min = num(props.min);
      const max = Math.max(min, num(props.max, 100));
      const lower = Math.max(min, Math.min(max, num(low, min)));
      const upper = Math.max(lower, Math.min(max, num(high, max)));
      return (
        <View style={{ gap: 4 }}>
          <Slider
            props={{ ...props, value: lower }}
            label={`${label} minimum`}
            onChange={(value) => context.dispatch(id, [Math.min(value, upper), upper])}
          />
          <Slider
            props={{ ...props, value: upper }}
            label={`${label} maximum`}
            onChange={(value) => context.dispatch(id, [lower, Math.max(value, lower)])}
          />
        </View>
      );
    }
    case "Checkbox":
      return (
        <Pressable
          style={control}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: props.value === true }}
          disabled={props.onChange !== true}
          onPress={() => context.dispatch(id, props.value !== true)}
        >
          <Text color={figureColors.strong}>
            {props.value === true ? "✓  " : "□  "}
            {label}
          </Text>
        </Pressable>
      );
    case "Action":
      return <Action props={props} />;
    case "Gallery":
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Nodes nodes={children} context={context} />
        </View>
      );
    case "Image":
    case "Audio":
      return (
        <AnswerMedia
          key={str(props.resolvedFileId)}
          type={type}
          props={props}
          onCitation={context.onCitation}
        />
      );
    case "Map":
    case "Chart":
      return (
        <Chart
          props={props}
          map={type === "Map"}
          onSelect={(value) => context.dispatch(id, value)}
        />
      );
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
    case "Select":
    case "Tabs":
      return (
        <View
          accessibilityRole={type === "Tabs" ? "tablist" : "radiogroup"}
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
              accessibilityRole={type === "Tabs" ? "tab" : "radio"}
              disabled={props.onChange !== true}
              accessibilityState={
                type === "Tabs"
                  ? { selected: props.value === index }
                  : { checked: props.value === index }
              }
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
      const citation =
        context.citations.get(chunkId) ??
        (props.sourceStatus === "resolved" && chunkId && fileId
          ? {
              chunkId,
              fileId,
              title: str(props.resolvedTitle, "Source"),
              page: resolvedPosition(props.resolvedPage, "page"),
              startSec: resolvedPosition(props.resolvedStartSec, "time"),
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
    case "Diagram":
      return <Diagram node={node} dispatch={context.dispatch} />;
    case "Table":
      return <Table props={props} />;
    default:
      return null;
  }
});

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

function Diagram({ node, dispatch }: { node: RenderNode; dispatch: AnswerContext["dispatch"] }) {
  const [viewport, setViewport] = useState(initialDiagramViewport);
  const { zoom, x, y } = node.props.zoomable === true ? viewport : initialDiagramViewport;
  const half = 0.5 / zoom;
  const panControls = [
    { label: "Pan left", symbol: "←", dx: -1, dy: 0, disabled: x <= half },
    { label: "Pan right", symbol: "→", dx: 1, dy: 0, disabled: x >= 1 - half },
    { label: "Pan up", symbol: "↑", dx: 0, dy: -1, disabled: y <= half },
    { label: "Pan down", symbol: "↓", dx: 0, dy: 1, disabled: y >= 1 - half },
  ];
  const [layoutWidth, setLayoutWidth] = useState(0);
  const width = Math.max(1, coordinate(node.props.width, 600));
  const height = Math.max(1, coordinate(node.props.height, 240));
  const displayHeight = Math.min(height, 320);
  const pixelsPerUnit = zoom * Math.min(layoutWidth / width, displayHeight / height);
  const points = editablePoints(node.children);
  return (
    <View accessibilityLabel={str(node.props.label, "Diagram")} style={{ gap: 8 }}>
      {node.props.zoomable === true ? (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            style={control}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
            disabled={zoom === 1}
            onPress={() =>
              setViewport((current) =>
                diagramViewport(Math.max(1, current.zoom / 1.5), current.x, current.y),
              )
            }
          >
            <Text>−</Text>
          </Pressable>
          <Pressable
            style={control}
            accessibilityRole="button"
            accessibilityLabel="Reset diagram view"
            disabled={zoom === 1}
            onPress={() => setViewport(initialDiagramViewport)}
          >
            <Text>{Math.round(zoom * 100)}%</Text>
          </Pressable>
          <Pressable
            style={control}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
            disabled={zoom === 4}
            onPress={() =>
              setViewport((current) =>
                diagramViewport(Math.min(4, current.zoom * 1.5), current.x, current.y),
              )
            }
          >
            <Text>+</Text>
          </Pressable>
        </View>
      ) : null}
      {zoom > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {panControls.map(({ label, symbol, dx, dy, disabled }) => (
            <Pressable
              key={label}
              style={[control, { minWidth: 44, alignItems: "center" }]}
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={disabled}
              onPress={() =>
                setViewport((current) => {
                  const step = 0.25 / current.zoom;
                  return diagramViewport(
                    current.zoom,
                    current.x + dx * step,
                    current.y + dy * step,
                  );
                })
              }
            >
              <Text>{symbol}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={str(node.props.label, "Diagram")}
        onLayout={({ nativeEvent }) => setLayoutWidth(nativeEvent.layout.width)}
      >
        <Svg
          width="100%"
          height={displayHeight}
          viewBox={`${width * (x - half)} ${height * (y - half)} ${width / zoom} ${height / zoom}`}
        >
          {node.children.map((child) => (
            <DiagramShape
              key={child.id}
              node={child}
              dispatch={dispatch}
              pixelsPerUnit={pixelsPerUnit}
            />
          ))}
        </Svg>
      </View>
      {points.map((point) => (
        <PointAccessibility key={point.id} node={point} dispatch={dispatch} />
      ))}
    </View>
  );
}

function editablePoints(nodes: readonly RenderNode[]): RenderNode[] {
  return nodes.flatMap((node) =>
    node.type === "Point" && node.props.onChange === true ? [node] : editablePoints(node.children),
  );
}

function PointAccessibility({
  node,
  dispatch,
}: {
  node: RenderNode;
  dispatch: AnswerContext["dispatch"];
}) {
  const x = coordinate(node.props.x);
  const y = coordinate(node.props.y);
  const label = str(node.props.label, "Point");
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: `${tick(x)}, ${tick(y)}` }}
      accessibilityActions={[
        { name: "increment", label: "Move right" },
        { name: "decrement", label: "Move left" },
        { name: "moveUp", label: "Move up" },
        { name: "moveDown", label: "Move down" },
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        switch (nativeEvent.actionName) {
          case "increment":
            dispatch(node.id, [x + 1, y]);
            break;
          case "decrement":
            dispatch(node.id, [x - 1, y]);
            break;
          case "moveUp":
            dispatch(node.id, [x, y - 1]);
            break;
          case "moveDown":
            dispatch(node.id, [x, y + 1]);
            break;
        }
      }}
    >
      <Text variant="meta">
        {label} · {tick(x)}, {tick(y)}
      </Text>
    </View>
  );
}

const DiagramShape = memo(function DiagramShape({
  node,
  dispatch,
  pixelsPerUnit,
  matrix = diagramIdentity,
}: {
  node: RenderNode;
  dispatch: AnswerContext["dispatch"];
  pixelsPerUnit: number;
  matrix?: DiagramMatrix;
}) {
  const { type, props, children } = node;
  const opacity = diagramOpacity(props.opacity);
  switch (type) {
    case "Group": {
      const group = diagramTransform(str(props.transform));
      const combined = composeDiagramMatrix(matrix, group.matrix);
      return (
        <G transform={group.transform || undefined} opacity={opacity}>
          {children.map((child) => (
            <DiagramShape
              key={child.id}
              node={child}
              dispatch={dispatch}
              pixelsPerUnit={pixelsPerUnit}
              matrix={combined}
            />
          ))}
        </G>
      );
    }
    case "Point":
      return (
        <DiagramPoint
          node={node}
          dispatch={dispatch}
          pixelsPerUnit={pixelsPerUnit}
          matrix={matrix}
        />
      );
    case "Circle":
      return (
        <Circle
          opacity={opacity}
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
          opacity={opacity}
          x1={coordinate(props.x1)}
          y1={coordinate(props.y1)}
          x2={coordinate(props.x2)}
          y2={coordinate(props.y2)}
          stroke={figureColors.strong}
        />
      );
    case "Path": {
      const path = diagramPath(props.d);
      return path ? (
        <Path opacity={opacity} d={path} fill="none" stroke={figureColors.strong} />
      ) : null;
    }
    case "Label":
      return (
        <SvgText opacity={opacity} x={coordinate(props.x)} y={coordinate(props.y)} {...axisText}>
          {str(props.value)}
        </SvgText>
      );
    default:
      return null;
  }
});

function DiagramPoint({
  node,
  dispatch,
  pixelsPerUnit,
  matrix = diagramIdentity,
}: {
  node: RenderNode;
  dispatch: AnswerContext["dispatch"];
  pixelsPerUnit: number;
  matrix?: DiagramMatrix;
}) {
  const start = useRef<{ pageX: number; pageY: number; x: number; y: number } | null>(null);
  const x = coordinate(node.props.x);
  const y = coordinate(node.props.y);
  const enabled = node.props.onChange === true && pixelsPerUnit > 0;
  const update = (event: GestureResponderEvent) => {
    if (!start.current) return;
    const { pageX, pageY } = event.nativeEvent;
    const origin = start.current;
    const delta = diagramDisplacement(
      matrix,
      (pageX - origin.pageX) / pixelsPerUnit,
      (pageY - origin.pageY) / pixelsPerUnit,
    );
    if (delta)
      dispatch(node.id, [coordinate(origin.x + delta[0], x), coordinate(origin.y + delta[1], y)]);
  };
  return (
    <G>
      <Circle
        cx={x}
        cy={y}
        opacity={diagramOpacity(node.props.opacity)}
        r={Math.max(3, coordinate(node.props.r, 4))}
        fill={figureColors.lit}
      />
      {enabled ? (
        <Circle
          cx={x}
          cy={y}
          r={Math.max(6, 22 / pixelsPerUnit)}
          fill="transparent"
          onStartShouldSetResponder={() => true}
          onResponderGrant={({ nativeEvent }) => {
            start.current = { pageX: nativeEvent.pageX, pageY: nativeEvent.pageY, x, y };
          }}
          onResponderMove={update}
          onResponderRelease={() => {
            start.current = null;
          }}
          onResponderTerminate={() => {
            start.current = null;
          }}
        />
      ) : null}
    </G>
  );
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

function Disclosure({ node, context }: { node: RenderNode; context: AnswerContext }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Pressable
        style={control}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
      >
        <Text color={figureColors.strong}>
          {expanded ? "▾ " : "▸ "}
          {str(node.props.label, node.type === "Hint" ? "Hint" : "Details")}
        </Text>
      </Pressable>
      {expanded ? <Nodes nodes={node.children} context={context} /> : null}
    </View>
  );
}

function Action({ props }: { props: RenderNode["props"] }) {
  const invoke = useContext(AnswerActionContext);
  const action = str(props.action);
  if (!["ask", "save", "insert", "compare"].includes(action) || typeof props.value !== "string")
    return null;
  const value = props.value;
  return (
    <Pressable
      style={control}
      accessibilityRole="button"
      disabled={!invoke}
      onPress={() => invoke?.(action, value)}
    >
      <Text color={figureColors.strong}>{str(props.label, action)}</Text>
    </Pressable>
  );
}

function bounds(props: RenderNode["props"], defaults: [number, number] = [0, 100]) {
  const min = num(props.min, defaults[0]);
  const max = Math.max(min, num(props.max, defaults[1]));
  const step = num(props.step, 1) > 0 ? num(props.step, 1) : 1;
  const clamp = (candidate: number) => Math.min(max, Math.max(min, candidate));
  return { min, max, step, clamp };
}

function Input({
  node,
  onChange,
}: {
  node: RenderNode;
  onChange: (value: number | string) => void;
}) {
  const { props, type } = node;
  const [draft, setDraft] = useState<string | null>(null);
  const numeric = type === "NumberInput";
  const label = str(props.label);
  const shown = draft ?? str(props.value);
  return (
    <View style={{ minWidth: 140, gap: 4 }}>
      <Text color={figureColors.strong}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        editable={props.onChange === true}
        inputMode={numeric ? "decimal" : "text"}
        maxLength={2048}
        placeholder={str(props.placeholder)}
        placeholderTextColor={figureColors.text}
        style={{ ...boundary, color: figureColors.strong, paddingHorizontal: 10, minHeight: 44 }}
        value={shown}
        onChangeText={(text) => {
          if (!numeric) {
            onChange(text);
            return;
          }
          setDraft(text);
        }}
        onBlur={() => {
          if (draft === null) return;
          const value = Number(draft);
          const { min, step, clamp } = bounds(props, [-Infinity, Infinity]);
          if (draft.trim() && Number.isFinite(value)) {
            const origin = Number.isFinite(min) ? min : 0;
            const snapped =
              typeof props.step === "number" && props.step > 0
                ? Number((origin + Math.round((value - origin) / step) * step).toPrecision(12))
                : value;
            onChange(clamp(snapped));
          }
          setDraft(null);
        }}
      />
    </View>
  );
}

function Stepper({
  props,
  onChange,
}: {
  props: RenderNode["props"];
  onChange: (value: number) => void;
}) {
  const { min, max, step, clamp } = bounds(props);
  const value = clamp(num(props.value, min));
  const label = str(props.label);
  return (
    <View style={{ gap: 4 }}>
      <Text color={figureColors.strong}>{label}</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <Pressable
          style={control}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label}`}
          disabled={props.onChange !== true || value <= min}
          onPress={() => onChange(clamp(Number((value - step).toPrecision(12))))}
        >
          <Text>−</Text>
        </Pressable>
        <Text variant="mono" accessibilityLiveRegion="polite">
          {sliderReading(String(value), str(props.unit))}
        </Text>
        <Pressable
          style={control}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label}`}
          disabled={props.onChange !== true || value >= max}
          onPress={() => onChange(clamp(Number((value + step).toPrecision(12))))}
        >
          <Text>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const seriesColors = ["#e6e6e6", "#91cfff", "#ffd087", "#a6e6ab", "#eba5e4"] as const;
const seriesColor = (index: number) => seriesColors[index % seriesColors.length] ?? seriesColors[0];

function Chart({
  props,
  map,
  onSelect,
}: {
  props: RenderNode["props"];
  map: boolean;
  onSelect: (value: number[]) => void;
}) {
  const heatmap = !map && props.kind === "heatmap";
  const rows = items(props.values).map(items);
  const rowCount = rows.length;
  const columnCount = Math.max(1, ...rows.map((row) => row.length));
  const raw = map ? [items(props.points)] : items(props.series).map(items);
  const labels = items(props.labels).map((value) => str(value));
  const series = raw.map((points) =>
    points.flatMap((point, index) => {
      const [first, second] = items(point);
      if (
        typeof first !== "number" ||
        typeof second !== "number" ||
        !Number.isFinite(first) ||
        !Number.isFinite(second) ||
        Math.abs(first) > 1e16 ||
        Math.abs(second) > 1e16
      )
        return [];
      if (map && (Math.abs(first) > 90 || Math.abs(second) > 180)) return [];
      return [{ x: map ? second : first, y: map ? first : second, index }];
    }),
  );
  const data = series.flat();
  const minX = map ? -180 : Math.min(...data.map((point) => point.x));
  const maxX = map ? 180 : Math.max(...data.map((point) => point.x));
  const minY = map ? -90 : Math.min(...data.map((point) => point.y));
  const maxY = map ? 90 : Math.max(...data.map((point) => point.y));
  const x = (value: number) => (minX === maxX ? 174 : 44 + (260 * (value - minX)) / (maxX - minX));
  const y = (value: number) => (minY === maxY ? 106 : 184 - (154 * (value - minY)) / (maxY - minY));
  const values = rows.flatMap((row) =>
    row.filter((value): value is number => typeof value === "number" && Number.isFinite(value)),
  );
  const magnitude = Math.max(1, ...values.map(Math.abs));
  const min = Math.min(...values) / magnitude;
  const max = Math.max(...values) / magnitude;
  const entries = heatmap
    ? rows.flatMap((row, i) =>
        row.flatMap((value, j) =>
          typeof value === "number" && Number.isFinite(value)
            ? [
                {
                  key: [i, j],
                  label: `${labels[i] || `Row ${i + 1}`}, column ${j + 1}: ${tick(value)}`,
                  value,
                },
              ]
            : [],
        ),
      )
    : series.flatMap((points, i) =>
        points.map((point) => ({
          key: [i, point.index],
          value: point.y,
          label: `${labels[map ? point.index : i] || (map ? "Location" : `Series ${i + 1}`)}: ${tick(map ? point.y : point.x)}, ${tick(map ? point.x : point.y)}`,
        })),
      );
  const [first, second] = items(props.value);
  const selected = entries.findIndex(({ key }) => key[0] === first && key[1] === second);
  const label = str(
    props.label,
    map
      ? "Coordinate map"
      : heatmap
        ? "Heatmap"
        : props.kind === "scatter"
          ? "Scatter chart"
          : "Line chart",
  );
  const enabled = !map && props.onChange === true && entries.length > 0;
  const pick = (direction: number) => {
    const index =
      selected < 0
        ? direction > 0
          ? 0
          : entries.length - 1
        : Math.min(entries.length - 1, Math.max(0, selected + direction));
    const entry = entries[index];
    if (entry) onSelect(entry.key);
  };
  if (!entries.length) return null;
  const legends = !heatmap && !map ? labels : [];
  return (
    <View
      accessible
      accessibilityRole={enabled ? "adjustable" : "image"}
      accessibilityLabel={label}
      accessibilityValue={{
        text:
          entries[selected]?.label ??
          (map ? entries.map((entry) => entry.label).join("; ") : `${entries.length} values`),
      }}
      accessibilityActions={enabled ? [{ name: "increment" }, { name: "decrement" }] : []}
      onAccessibilityAction={({ nativeEvent }) => {
        if (enabled) pick(nativeEvent.actionName === "increment" ? 1 : -1);
      }}
      style={{ width: "100%", gap: 4 }}
    >
      <Svg width="100%" height={228} viewBox="0 0 320 228">
        <SvgText x={44} y={16} {...axisText}>
          {str(props.yLabel, map ? "Latitude" : "")}
        </SvgText>
        <SvgText x={304} y={220} textAnchor="end" {...axisText}>
          {str(props.xLabel, map ? "Longitude" : "")}
        </SvgText>
        {!heatmap ? (
          <>
            {plotTicks(minX, maxX).map((value) => (
              <G key={value}>
                <Line x1={x(value)} x2={x(value)} y1={30} y2={184} stroke={figureColors.faint} />
                <SvgText x={x(value)} y={199} textAnchor="middle" {...axisText}>
                  {tick(value)}
                </SvgText>
              </G>
            ))}
            {plotTicks(minY, maxY).map((value) => (
              <G key={value}>
                <Line x1={44} x2={304} y1={y(value)} y2={y(value)} stroke={figureColors.faint} />
                <SvgText x={37} y={y(value) + 3} textAnchor="end" {...axisText}>
                  {tick(value)}
                </SvgText>
              </G>
            ))}
            <Path d="M44 30V184H304" fill="none" stroke={figureColors.mid} />
            {series.map((points, index) => {
              const color = seriesColor(index);
              return (
                <G key={index}>
                  {!map && props.kind !== "scatter" && points.length > 1 ? (
                    <Polyline
                      points={points.map((point) => `${x(point.x)},${y(point.y)}`).join(" ")}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                    />
                  ) : null}
                  {points.map((point) => {
                    const active = first === index && second === point.index;
                    const cx = x(point.x);
                    const cy = y(point.y);
                    return (
                      <G key={point.index}>
                        <Circle
                          cx={cx}
                          cy={cy}
                          r={active ? 6 : 3}
                          fill={color}
                          stroke={active ? "#fff" : "none"}
                        />
                        {map && labels[point.index] ? (
                          <SvgText x={cx + 5} y={cy - 5} {...axisText}>
                            {labels[point.index]}
                          </SvgText>
                        ) : null}
                        {enabled ? (
                          <Circle
                            cx={cx}
                            cy={cy}
                            r={15}
                            fill="transparent"
                            onPress={() => onSelect([index, point.index])}
                          />
                        ) : null}
                      </G>
                    );
                  })}
                </G>
              );
            })}
          </>
        ) : (
          entries.map(({ key: [row = 0, column = 0], value }) => {
            const width = 260 / columnCount;
            const height = 154 / rowCount;
            const active = row === first && column === second;
            const weight = max === min ? 0.7 : (value / magnitude - min) / (max - min);
            return (
              <Rect
                key={`${row}:${column}`}
                x={44 + column * width}
                y={30 + row * height}
                width={width}
                height={height}
                fill={seriesColors[1]}
                fillOpacity={0.2 + 0.8 * weight}
                stroke={active ? "#fff" : figureColors.card}
                strokeWidth={active ? 2 : 1}
                {...(enabled ? { onPress: () => onSelect([row, column]) } : {})}
              />
            );
          })
        )}
      </Svg>
      {legends.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {legends.map((name, index) => (
            <Text key={index} color={seriesColor(index)}>
              {name}
            </Text>
          ))}
        </View>
      ) : null}
      {selected >= 0 ? (
        <Text accessibilityLiveRegion="polite">{entries[selected]?.label}</Text>
      ) : null}
    </View>
  );
}
