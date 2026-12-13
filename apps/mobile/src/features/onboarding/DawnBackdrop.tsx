import { useEffect } from "react";
import { useIsFocused } from "@react-navigation/native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useMotionPreference } from "./useMotionPreference";

// Composite a single oversized native layer. No JS frame loop or full-screen blur.
export function DawnBackdrop({ dimmed }: { dimmed: boolean }) {
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const phase = useSharedValue(0);
  useEffect(() => {
    phase.value = 0;
    if (focused && !reduced) {
      phase.value = withRepeat(
        withTiming(2 * Math.PI, { duration: 24000, easing: Easing.linear }),
        -1,
      );
    }
    return () => cancelAnimation(phase);
  }, [focused, reduced, phase]);
  const motion = useAnimatedStyle(() => ({
    transform: [
      { translateX: 32 * Math.sin(phase.value) },
      { translateY: 48 * Math.cos(phase.value) },
      { rotate: 5 * Math.sin(phase.value) + "deg" },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[{ position: "absolute", inset: -112, opacity: dimmed ? 0.55 : 0.88 }, motion]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="indigo" cx="50%" cy="50%" r="60%">
            <Stop offset="0" stopColor="#3b3fa8" />
            <Stop offset="1" stopColor="#090920" />
          </RadialGradient>
          <RadialGradient id="blue" cx="26%" cy="22%" r="40%">
            <Stop offset="0" stopColor="#abc4ff" />
            <Stop offset="1" stopColor="#7a6cf0" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="orchid" cx="78%" cy="75%" r="42%">
            <Stop offset="0" stopColor="#d9b8ff" />
            <Stop offset="0.35" stopColor="#a85bea" />
            <Stop offset="1" stopColor="#7a6cf0" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="ink" cx="50%" cy="50%" r="36%">
            <Stop offset="0" stopColor="#090920" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#090920" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {["indigo", "blue", "orchid", "ink"].map((id) => (
          <Rect key={id} width="100" height="100" fill={`url(#${id})`} />
        ))}
      </Svg>
    </Animated.View>
  );
}
