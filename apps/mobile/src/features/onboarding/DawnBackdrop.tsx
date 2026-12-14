import { useEffect } from "react";
import { AppState, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useMotionPreference } from "./useMotionPreference";

// Composite soft native layers. Keep the expensive gradient rasterization out of the frame loop.
function Glow({
  color,
  phase,
  offset,
  bottom = false,
}: {
  color: string;
  phase: SharedValue<number>;
  offset: number;
  bottom?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const motion = useAnimatedStyle(() => {
    const t = phase.value;
    return {
      transform: [
        { translateX: width * (0.25 * Math.sin(t + offset) + 0.12 * Math.cos(2 * t - offset)) },
        { translateY: height * 0.075 * Math.cos(2 * t + offset) },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: "-30%",
          width: "160%",
          height: "72%",
          top: bottom ? "59%" : "-31%",
        },
        motion,
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} />
            <Stop offset={0.4} stopColor={color} stopOpacity={0.78} />
            <Stop offset={0.78} stopColor={color} stopOpacity={0.13} />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#glow)" />
      </Svg>
    </Animated.View>
  );
}

export function DawnBackdrop({
  dimmed = false,
  focused = true,
}: {
  dimmed?: boolean;
  focused?: boolean;
}) {
  const reduced = useMotionPreference();
  const phase = useSharedValue(0);
  useEffect(() => {
    function sync() {
      cancelAnimation(phase);
      phase.value = 0;
      if (!focused || reduced || AppState.currentState !== "active") return;
      phase.value = withRepeat(
        withTiming(2 * Math.PI, { duration: 24000, easing: Easing.linear }),
        -1,
      );
    }
    sync();
    const subscription = AppState.addEventListener("change", sync);
    return () => {
      subscription.remove();
      cancelAnimation(phase);
    };
  }, [focused, reduced, phase]);
  return (
    <View
      pointerEvents="none"
      accessible={false}
      style={[
        StyleSheet.absoluteFill,
        { overflow: "hidden", backgroundColor: "#03050a", opacity: dimmed ? 0.26 : 0.96 },
      ]}
    >
      <Glow phase={phase} color="#00bcb7" offset={0.8} />
      <Glow phase={phase} color="#a6f8e4" offset={3.7} />
      <Glow phase={phase} color="#849ff4" offset={4.3} bottom />
      <Glow phase={phase} color="#efccf6" offset={1.9} bottom />
    </View>
  );
}
