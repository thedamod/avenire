import { useEffect } from "react";
import { View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { WORDMARK_LENGTH, WORDMARK_PATH } from "./wordmark";
import { useMotionPreference } from "./useMotionPreference";

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedDot = Animated.createAnimatedComponent(Path);

export function Wordmark({
  animate = false,
  width = 290,
  frosted = false,
}: {
  animate?: boolean;
  width?: number;
  frosted?: boolean;
}) {
  const reducedMotion = useMotionPreference();
  const offset = useSharedValue(animate && !reducedMotion ? WORDMARK_LENGTH : 0);
  const dotProps = useAnimatedProps(() => ({ opacity: Math.max(0, 1 - offset.value / 40) }));
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: offset.value }));

  useEffect(() => {
    offset.value = animate && !reducedMotion ? WORDMARK_LENGTH : 0;
    if (animate && !reducedMotion) {
      offset.value = withTiming(0, {
        duration: 1600,
        easing: Easing.bezier(0.77, 0, 0.175, 1),
        reduceMotion: ReduceMotion.System,
      });
    }
    return () => cancelAnimation(offset);
  }, [animate, reducedMotion, offset]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Avenire"
      style={{ maxWidth: "100%" }}
    >
      <Svg
        width={width}
        height={Math.round((width * 112) / 404)}
        viewBox="16 56 404 112"
        fill="none"
        accessible={false}
        style={{ maxWidth: "100%" }}
      >
        {frosted && (
          <>
            <Defs>
              <LinearGradient
                id="frost"
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="68"
                x2="0"
                y2="154"
              >
                <Stop stopColor="#e1fff8" offset="0" />
                <Stop stopColor="#97f7e5" offset={0.38} />
                <Stop stopColor="#47decd" offset={0.72} />
                <Stop stopColor="#1fb5b6" offset="1" />
              </LinearGradient>
            </Defs>
            <AnimatedDot
              d="M276 72v.5"
              stroke="#e1fff8"
              strokeWidth={8}
              strokeLinecap="round"
              animatedProps={dotProps}
            />
          </>
        )}
        <AnimatedPath
          d={WORDMARK_PATH}
          stroke={frosted ? "url(#frost)" : "#FFFFFF"}
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[WORDMARK_LENGTH, WORDMARK_LENGTH]}
          animatedProps={animatedProps}
        />
      </Svg>
    </View>
  );
}
