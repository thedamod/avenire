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
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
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
      { translateX: 24 * Math.sin(phase.value) },
      { translateY: 26 * Math.cos(phase.value) },
      { scale: 1.025 + 0.025 * Math.sin(phase.value * 2) },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[{ position: "absolute", inset: "-10%", opacity: dimmed ? 0.55 : 0.96 }, motion]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="dawn" x1="0" y1="0" x2="0" y2="100%">
            <Stop offset=".06" stopColor="#a6f8e4" />
            <Stop offset=".2" stopColor="#00bcb7" />
            <Stop offset=".44" stopColor="#06374a" />
            <Stop offset=".62" stopColor="#303970" />
            <Stop offset=".8" stopColor="#849ff4" />
            <Stop offset=".94" stopColor="#efccf6" />
          </LinearGradient>
          <RadialGradient id="ink" cx="50%" cy="50%" rx="90%" ry="41%">
            <Stop offset=".42" stopColor="#03050a" />
            <Stop offset="1" stopColor="#03050a" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {["dawn", "ink"].map((id) => (
          <Rect key={id} width="100" height="100" fill={`url(#${id})`} />
        ))}
      </Svg>
    </Animated.View>
  );
}
