"use client";

import { useRef, useState } from "react";
import { profiles, type UserSettings } from "@avenire/contracts";
import { call, type ClientRuntime } from "@avenire/client-runtime/rpc";
import type { Bot } from "@avenire/client-runtime/bots";

export const colorLabels = ["Jade", "Violet", "Coral", "Sky", "Honey", "Rose"];

export function useBotEditor(
  api: ClientRuntime,
  initial: Bot,
  saved: (bot: Bot, settings: UserSettings) => void,
  errorMessage: (cause: unknown) => string,
) {
  const [bot, set] = useState(initial);
  const [pending, busy] = useState(false);
  const [error, report] = useState("");
  const submitting = useRef(false);
  const canSave = !pending && !!bot.name.trim();
  async function save() {
    if (!canSave || submitting.current) return;
    submitting.current = true;
    busy(true);
    report("");
    try {
      const settings = await call(api, (c) => c["settings.update"]({ bot }));
      const profile = profiles(settings).find((b) => b.id === bot.id);
      if (!profile) throw new Error("The saved bot was not returned. Refresh your settings.");
      saved(profile, settings);
    } catch (cause) {
      submitting.current = false;
      report(errorMessage(cause));
      busy(false);
    }
  }
  return { bot, set, save, canSave, pending, error };
}
