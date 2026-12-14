import { useRef, useState } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import { colors } from "../../theme/tokens";
import { Button, Pressable, ScrollFade, Text } from "../../ui";
import { FeatureOverlay, FeatureSheetHeader } from "./FeatureOverlay";

const row = 44;
const pad = (value: number) => String(value).padStart(2, "0");
const hours = Array.from({ length: 12 }, (_, i) => String(i || 12));
const minutes = Array.from({ length: 60 }, (_, i) => pad(i));

function Wheel({
  label,
  options,
  index,
  select,
}: {
  label: string;
  options: string[];
  index: number;
  select: (index: number) => void;
}) {
  const ref = useRef<ScrollView>(null);
  const padding = useWindowDimensions().height < 480 ? row : row * 2;
  const initial = useRef({ x: 0, y: row * index });
  function move(next: number) {
    const i = (next + options.length) % options.length;
    select(i);
    ref.current?.scrollTo({ y: row * i, animated: false });
  }
  function settle(y: number) {
    select(Math.max(0, Math.min(options.length - 1, Math.round(y / row))));
  }
  return (
    <View
      style={{ width: 72 }}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: options[index]! }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={({ nativeEvent }) =>
        move(index + (nativeEvent.actionName === "increment" ? 1 : -1))
      }
    >
      <ScrollFade size={padding * 0.65} color={colors.sheet}>
        <ScrollView
          ref={ref}
          contentOffset={initial.current}
          onLayout={() => ref.current?.scrollTo({ y: row * index, animated: false })}
          snapToInterval={row}
          decelerationRate="fast"
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingVertical: padding }}
          onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.y)}
          onScrollEndDrag={({ nativeEvent }) => {
            if (nativeEvent.targetContentOffset) settle(nativeEvent.targetContentOffset.y);
            else if (!nativeEvent.velocity?.y) settle(nativeEvent.contentOffset.y);
          }}
        >
          {options.map((text, i) => (
            <Pressable
              key={text}
              onPress={() => move(i)}
              style={{ height: row, alignItems: "center", justifyContent: "center" }}
            >
              <Text
                color={i === index ? "fg" : "fg-2"}
                style={{
                  fontSize: i === index ? 23 : 19,
                  lineHeight: 28,
                  fontVariant: ["tabular-nums"],
                  fontWeight: i === index ? "600" : "400",
                }}
              >
                {text}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </ScrollFade>
    </View>
  );
}

type PickerProps = { value: string; onChange: (time: string) => void; onClose: () => void };

function TimeFields({ value, onChange, onClose }: PickerProps) {
  const padding = useWindowDimensions().height < 480 ? row : row * 2;
  const hour = Number(value.slice(0, 2));
  const [h, setHour] = useState(hour % 12);
  const [m, setMinute] = useState(Number(value.slice(3)));
  const [period, setPeriod] = useState(Math.floor(hour / 12));
  return (
    <View style={{ paddingBottom: 16, gap: 12 }}>
      <FeatureSheetHeader title="Ready by" onClose={onClose} />
      <View
        style={{
          marginHorizontal: 20,
          height: row + 2 * padding,
          flexDirection: "row",
          justifyContent: "center",
        }}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: padding,
            left: 0,
            right: 0,
            height: row,
            borderRadius: 12,
            backgroundColor: colors["surface-4"],
          }}
        />
        <Wheel label="Hour" options={hours} index={h} select={setHour} />
        <Text color="fg" style={{ alignSelf: "center", fontSize: 21 }}>
          :
        </Text>
        <Wheel label="Minute" options={minutes} index={m} select={setMinute} />
        <Wheel label="Time of day" options={["AM", "PM"]} index={period} select={setPeriod} />
      </View>
      <Button
        style={{ height: 44, borderRadius: 22, marginHorizontal: 20 }}
        onPress={() => {
          onChange(pad(h + period * 12) + ":" + pad(m));
          onClose();
        }}
      >
        Done
      </Button>
    </View>
  );
}

export function RoutineTimePicker({ visible, ...props }: PickerProps & { visible: boolean }) {
  return (
    <FeatureOverlay visible={visible} onClose={props.onClose}>
      <TimeFields {...props} />
    </FeatureOverlay>
  );
}
