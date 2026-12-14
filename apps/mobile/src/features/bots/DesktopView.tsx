import { useEffect, useState } from "react";
import { Image, AppState, View } from "react-native";
import { useAssetSource } from "../../lib/useAssetSource";
import { Text } from "../../ui";

export function DesktopView({ runId }: { runId: string }) {
  const [at, refresh] = useState(Date.now);
  const [failed, fail] = useState(false);
  const frame = useAssetSource(`/api/ruth/cloud/${encodeURIComponent(runId)}/screen`);
  const source = frame?.source;
  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === "active") refresh(Date.now());
    }, 3000);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={{ marginVertical: 12 }}>
      {source && (
        <Image
          accessibilityLabel="Current Cloud desktop"
          resizeMode="contain"
          style={{ width: "100%", aspectRatio: 16 / 9, opacity: failed ? 0 : 1 }}
          source={{ ...source, uri: source.uri + "?t=" + at, cache: "reload" }}
          onLoad={() => fail(false)}
          onError={() => fail(true)}
        />
      )}
      {failed || frame?.error ? (
        <Text>Desktop unavailable. Retrying…</Text>
      ) : !source ? (
        <Text>Connecting to desktop…</Text>
      ) : null}
    </View>
  );
}
