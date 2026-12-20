"use client";
import {
  answerDraft,
  answerProgressKey,
  connectAnswerProgress,
  forgetAnswerProgress,
} from "@avenire/client-runtime/answer-host";
import type { AnswerSessions } from "@avenire/client-runtime/answer-ui";
import { useCallback, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useSettings } from "~/features/settings/SettingsProvider";

const storage = {
  read: (key: string) => localStorage.getItem(key),
  write: (key: string, value: string) => localStorage.setItem(key, value),
};

export function useAnswerHost(sessions: AnswerSessions, threadId: string | undefined) {
  const owner = useSettings().data?.account.userId;
  const key = owner && threadId ? answerProgressKey(owner, threadId) : null;
  const composer = useRef<((text: string) => void) | null>(null);
  const perform = useCallback((action: string, value: string) => {
    const draft = answerDraft(action, value);
    if (draft) composer.current?.(draft);
  }, []);
  useEffect(() => {
    if (!key) return;
    const progress = connectAnswerProgress(sessions, key, storage, () => {
      toast.error("Couldn't save or load interactive progress on this device.", {
        id: "answer-progress",
      });
    });
    window.addEventListener("pagehide", progress.flush);
    return () => {
      window.removeEventListener("pagehide", progress.flush);
      progress.dispose();
    };
  }, [sessions, key]);
  return { composer, perform, forget: () => forgetLocalAnswers(owner, threadId) };
}

export function forgetLocalAnswers(owner: string | undefined, threadId: string | undefined) {
  if (!owner || !threadId) return;
  void forgetAnswerProgress(answerProgressKey(owner, threadId), (id) =>
    localStorage.removeItem(id),
  ).catch(() => toast.error("Couldn't clear local progress."));
}
