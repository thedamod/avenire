import {
  adornment,
  busyEyes,
  accessoryPaths,
  shapePaths,
  newBot,
  type Bot,
} from "@avenire/client-runtime/bots";
import { profiles, botColors, botShapes, accessories } from "@avenire/contracts";
import { call, invalidate } from "@avenire/client-runtime/rpc";
import { generateId } from "ai";
import { useState } from "react";
import { Animated, StyleSheet, Switch, TextInput, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Svg, Path, Rect } from "react-native-svg";
import { colors } from "../../theme/tokens";
import { Pressable, Text, Icon, errorMessage } from "../../ui";
import { useQuery } from "../../lib/useRpc";
import { useApi } from "../../state/api";

export const blankBot = () => newBot(generateId());
export function useBotSettings() {
  return useQuery((c) => c["settings.get"](), "settings").data?.settings;
}

export function BotAvatar({
  bot,
  size,
  interactive = false,
  working = false,
}: {
  bot: Bot;
  size: number;
  interactive?: boolean;
  working?: boolean;
}) {
  const reduced = useReducedMotion();
  const [gaze] = useState(() => new Animated.ValueXY());
  const offset = (amount: number) => ({
    transform: [
      { translateX: Animated.multiply(gaze.x, amount) },
      { translateY: Animated.multiply(gaze.y, amount * 0.8) },
    ],
  });
  const frame = { width: size, height: size };
  const path = shapePaths[bot.shape];
  const trim = adornment(bot);
  return (
    <View
      style={frame}
      onStartShouldSetResponder={() => interactive && !reduced}
      onResponderMove={({ nativeEvent: e }) => {
        const dx = e.locationX - size / 2,
          dy = e.locationY - size / 2,
          d = Math.max(25, Math.hypot(dx, dy));
        gaze.setValue({ x: dx / d, y: dy / d });
      }}
      onResponderRelease={() =>
        Animated.spring(gaze, { toValue: { x: 0, y: 0 }, useNativeDriver: true }).start()
      }
      onResponderTerminate={() => gaze.setValue({ x: 0, y: 0 })}
    >
      <Animated.View pointerEvents="none" style={[frame, offset(size * 0.045)]}>
        <Svg {...frame} viewBox="0 0 40 40">
          <Path d={path} fill={bot.color} />
          {!!trim.d && (
            <Path
              d={trim.d}
              transform={trim.transform}
              stroke={trim.ink}
              strokeWidth={trim.cups ? 2.4 : 1.5}
              fill={trim.fill}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {!!trim.cups && (
            <Path d={trim.cups} stroke={trim.ink} strokeWidth={5} strokeLinecap="round" />
          )}
        </Svg>
        <Animated.View style={[StyleSheet.absoluteFill, offset(size * 0.058)]}>
          <Svg {...frame} viewBox="0 0 40 40">
            {working ? (
              <Path
                d={busyEyes}
                stroke="#18151f"
                strokeWidth={2.4}
                fill="none"
                strokeLinecap="round"
              />
            ) : (
              [13, 27].map((x) => (
                <Rect
                  key={x}
                  x={x - 1.95}
                  y={17.5}
                  width={3.9}
                  height={7.4}
                  rx={2}
                  fill="#18151f"
                />
              ))
            )}
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
export function BotEditor({
  initial,
  owner,
  onSave,
  onCancel,
}: {
  initial: Bot;
  owner: Bot;
  onSave: (bot: Bot) => void;
  onCancel: () => void;
}) {
  const [bot, set] = useState(initial);
  const [pending, busy] = useState(false);
  const [error, report] = useState("");
  const api = useApi();

  const save = async () => {
    if (!bot.name.trim() || pending) return;
    busy(true);
    try {
      const settings = await call(api, (c) => c["settings.update"]({ bot }));
      invalidate(api, ["settings"]);
      onSave(profiles(settings).find((b) => b.id === bot.id)!);
    } catch (e) {
      report(errorMessage(e));
      busy(false);
    }
  };
  function options(key: "color" | "shape" | "accessory", values: readonly string[]) {
    return (
      <View style={s.row}>
        {values.map((value, index) => {
          const preview = { ...bot, [key]: value };
          const active = value === bot[key];
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={
                key === "color" ? ["Jade", "Violet", "Coral", "Sky", "Honey", "Rose"][index] : value
              }
              onPress={() => set(preview)}
              style={[s.choice, active && { borderColor: colors.fg }]}
            >
              {key === "color" ? (
                <View
                  style={{
                    backgroundColor: value,
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {active && <Icon name="check" color={colors.bg} size={16} />}
                </View>
              ) : (
                <Svg width={30} height={30} viewBox="0 0 40 40">
                  {key === "shape" ? (
                    <Path d={shapePaths[preview.shape]} fill={bot.color} />
                  ) : (
                    <Path
                      d={accessoryPaths[preview.accessory] || "M10 30L30 10"}
                      transform={
                        preview.accessory === "Bow"
                          ? "translate(-8 13)"
                          : preview.accessory === "Cap" || preview.accessory === "Sprout"
                            ? "translate(0 12)"
                            : preview.accessory === "Headphones"
                              ? "translate(0 8)"
                              : "translate(0 0)"
                      }
                      stroke={colors.fg}
                      strokeWidth={2.2}
                      fill="none"
                      strokeLinecap="round"
                    />
                  )}
                </Svg>
              )}
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View style={{ gap: 12, paddingBottom: 24 }}>
      <View style={s.row}>
        <Pressable disabled={pending} onPress={onCancel}>
          <Text>Cancel</Text>
        </Pressable>
        <Text variant="rowTitle">{initial.name ? "Edit bot" : "New bot"}</Text>
        <Pressable disabled={pending || !bot.name.trim()} onPress={() => void save()}>
          <Text color={bot.name.trim() ? "accent" : "fg-3"}>
            {pending ? "Saving…" : initial.name ? "Save" : "Create"}
          </Text>
        </Pressable>
      </View>
      <View style={{ alignSelf: "center" }}>
        <BotAvatar interactive bot={bot} size={110} />
      </View>
      <Text>Name</Text>
      <TextInput
        accessibilityLabel="Name"
        style={s.field}
        maxLength={32}
        value={bot.name}
        onChangeText={(name) => set({ ...bot, name })}
      />
      <Text>Shape</Text>
      {options("shape", botShapes)}
      <Text>Color</Text>
      {options("color", botColors)}
      <Text>Accessory</Text>
      {options("accessory", accessories)}
      <Text>Role</Text>
      <TextInput
        accessibilityLabel="Role"
        maxLength={90}
        style={s.field}
        value={bot.role}
        onChangeText={(role) => set({ ...bot, role })}
      />
      <Text>Instructions</Text>
      <TextInput
        accessibilityLabel="Instructions"
        maxLength={2000}
        style={[s.field, { minHeight: 88, textAlignVertical: "top" }]}
        multiline
        value={bot.instructions}
        onChangeText={(instructions) => set({ ...bot, instructions })}
      />
      <View style={s.row}>
        <Text style={{ flex: 1 }}>
          {bot.id === "ava" ? "Delegate to specialists" : `Accept requests from ${owner.name}`}
        </Text>
        <Switch
          accessibilityLabel="Delegation"
          value={bot.delegation}
          onValueChange={(delegation) => set({ ...bot, delegation })}
        />
      </View>
      {error && <Text color="red">{error}</Text>}
    </View>
  );
}
const s = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    justifyContent: "space-between",
    minHeight: 44,
  },
  choice: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 20,
    height: 46,
  },
  field: {
    fontSize: 16,
    color: colors.fg,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors["line-2"],
  },
});
