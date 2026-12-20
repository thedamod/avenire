import { answerProgressKey, connectAnswerProgress } from "@avenire/client-runtime/answer-host";
import type { AnswerSessions } from "@avenire/client-runtime/answer-ui";
import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { authClient } from "../../../state/auth";

const storage =
  Platform.OS === "web"
    ? {
        read: (key: string) => localStorage.getItem(key),
        write: (key: string, value: string) => localStorage.setItem(key, value),
      }
    : { read: SecureStore.getItemAsync, write: SecureStore.setItemAsync };

export function useAnswerProgress(
  sessions: AnswerSessions,
  threadId: string,
  onError: (cause: unknown) => void,
) {
  const owner = authClient.useSession().data?.user.id;
  useEffect(() => {
    if (!owner) return;
    const progress = connectAnswerProgress(
      sessions,
      answerProgressKey(owner, threadId),
      storage,
      onError,
    );
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") progress.flush();
    });
    return () => {
      subscription.remove();
      progress.dispose();
    };
  }, [sessions, threadId, owner, onError]);
}
