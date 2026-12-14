import { View } from "react-native";
import { DawnBackdrop } from "../features/onboarding/DawnBackdrop";
import { Wordmark } from "../features/onboarding/Wordmark";

export function BootScreen({ onReady }: { onReady?: () => void }) {
  return (
    <View
      accessibilityLabel="Loading Avenire"
      onLayout={onReady}
      style={{
        flex: 1,
        backgroundColor: "#03050a",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <DawnBackdrop />
      <Wordmark width={220} frosted />
    </View>
  );
}
