import type { RenderNode } from "@avenire/client-runtime/answer-ui";
import type { FileId } from "@avenire/contracts";
import { useEvent } from "expo";
import { useVideoPlayer } from "expo-video";
import { Image } from "expo-image";
import { Fragment, memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { Renderer, useMarkdown } from "react-native-marked";
import { apiUrl } from "../../../state/auth";
import { Pressable, Text } from "../../../ui";
import { makeMarkdownStyles, markdownTheme } from "./CitedMarkdown";
import { useCitationSource } from "../citations/data";
import { resolvedPosition } from "./answerPresentation";
import { citationLabel, type Citation } from "./citations";

class AnswerMarkdownRenderer extends Renderer {
  override html(): ReactNode {
    return null;
  }

  override link(children: string | ReactNode[]): ReactNode {
    return this.text(children);
  }

  override image(_url: string, alt?: string): ReactNode {
    return this.text(alt ?? "");
  }

  override linkImage(_href: string, _url: string, alt?: string): ReactNode {
    return this.text(alt ?? "");
  }
}

const styles = makeMarkdownStyles("chat");

export const AnswerRichText = memo(function AnswerRichText({ value }: { value: string }) {
  const renderer = useMemo(() => new AnswerMarkdownRenderer(), []);
  const content = useMarkdown(value, {
    colorScheme: "dark",
    renderer,
    theme: markdownTheme,
    styles,
  });
  return (
    <View>
      {content.map((child, index) => (
        <Fragment key={index}>{child}</Fragment>
      ))}
    </View>
  );
});

export function AnswerMedia({
  type,
  props,
  onCitation,
}: {
  type: "Image" | "Audio";
  props: RenderNode["props"];
  onCitation: (citation: Citation) => void;
}) {
  const label = typeof props.label === "string" && props.label ? props.label : type;
  if (
    props.sourceStatus !== "resolved" ||
    typeof props.resolvedFileId !== "string" ||
    !props.resolvedFileId
  ) {
    return (
      <Text variant="meta" accessibilityLiveRegion="polite">
        {label} · {props.sourceStatus === "loading" ? "Loading…" : "Unavailable"}
      </Text>
    );
  }
  const citation = {
    chunkId: typeof props.chunkId === "string" ? props.chunkId : props.resolvedFileId,
    fileId: props.resolvedFileId,
    title: typeof props.resolvedTitle === "string" ? props.resolvedTitle : label,
    page: resolvedPosition(props.resolvedPage, "page"),
    startSec: resolvedPosition(props.resolvedStartSec, "time"),
    slide: null,
  };
  return (
    <View style={{ flexGrow: 1, minWidth: 140, gap: 6 }}>
      {props.resolvedKind === "pdf" ? null : (
        <MediaContent type={type} citation={citation} label={label} />
      )}
      <Pressable
        accessibilityRole="link"
        style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => onCitation(citation)}
      >
        <Text color="accent-text">
          {props.resolvedKind === "pdf"
            ? `${label} · ${citationLabel(citation)}`
            : `Open ${citationLabel(citation)}`}
        </Text>
      </Pressable>
    </View>
  );
}

function MediaContent({
  type,
  citation,
  label,
}: {
  type: "Image" | "Audio";
  citation: Citation;
  label: string;
}) {
  const { data, loading, error } = useCitationSource(citation.fileId as FileId);
  const [failedUrl, setFailedUrl] = useState<string>();
  if (loading)
    return (
      <Text variant="meta" accessibilityLiveRegion="polite">
        {label} · Loading…
      </Text>
    );
  const url = data?.content?.url;
  const expectedKind = type === "Image" ? "image" : "audio";
  if (error || !url || url === failedUrl || data?.file.kind !== expectedKind) {
    return (
      <Text variant="meta" accessibilityLiveRegion="polite">
        {label} · Unavailable
      </Text>
    );
  }
  const uri = new URL(url, apiUrl).toString();
  return type === "Image" ? (
    <Image
      source={uri}
      accessibilityLabel={label}
      accessible
      contentFit="contain"
      style={{ height: 168, width: "100%" }}
      onError={() => setFailedUrl(url)}
    />
  ) : (
    <AudioContent
      key={JSON.stringify([uri, citation.startSec])}
      uri={uri}
      start={citation.startSec ?? 0}
      label={label}
    />
  );
}

function AudioContent({ uri, start, label }: { uri: string; start: number; label: string }) {
  const player = useVideoPlayer(uri);
  const { status } = useEvent(player, "statusChange", { status: player.status });
  const { isPlaying } = useEvent(player, "playingChange", { isPlaying: player.playing });
  useEffect(() => {
    if (status === "readyToPlay") player.currentTime = Math.min(start, player.duration || start);
  }, [player, start, status]);
  if (status === "error")
    return <Text accessibilityLiveRegion="polite">{label} · Playback unavailable</Text>;
  return (
    <Pressable
      style={{ minHeight: 44, justifyContent: "center" }}
      accessibilityRole="button"
      disabled={status !== "readyToPlay"}
      onPress={() => {
        if (isPlaying) player.pause();
        else {
          if (player.duration && player.currentTime >= player.duration) player.currentTime = start;
          player.play();
        }
      }}
    >
      <Text>
        {status !== "readyToPlay"
          ? `Loading ${label}…`
          : `${isPlaying ? "Pause" : "Play"} ${label}`}
      </Text>
    </Pressable>
  );
}
