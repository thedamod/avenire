"use client";

import { type Bot, newBot, shapePaths, accessoryPaths } from "@avenire/client-runtime/bots";
import { call } from "@avenire/client-runtime/rpc";
import { profiles, botColors, botShapes, accessories } from "@avenire/contracts";
import { Switch } from "@avenire/ui/components/switch";
import { generateId } from "ai";
import { Check, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { useApi, errorMessage } from "~/lib/rpc";
import { useSettings } from "../settings/SettingsProvider";
import { BotAvatar } from "./BotAvatar";
import styles from "./bots.module.css";

export const blankBot = () => newBot(generateId());

export function BotEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: Bot;
  onSave: (bot: Bot) => void;
  onCancel: () => void;
}) {
  const [bot, set] = useState(initial);
  const [pending, busy] = useState(false);
  const [error, report] = useState("");
  const api = useApi();
  const { setData, data } = useSettings();
  const save = async () => {
    if (!bot.name.trim() || pending) return;
    busy(true);
    report("");
    try {
      const settings = await call(api, (c) => c["settings.update"]({ bot }));
      setData((prev) => (prev ? { ...prev, settings } : prev));
      onSave(profiles(settings).find((b) => b.id === bot.id)!);
    } catch (e) {
      report(errorMessage(e));
      busy(false);
    }
  };
  const owner = profiles(data?.settings)[0]!;
  return (
    <form
      className={styles.editor}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className={styles.bar}>
        <button type="button" disabled={pending} onClick={onCancel}>
          Cancel
        </button>
        <strong>{initial.name ? "Edit bot" : "New bot"}</strong>
        <button
          className="font-semibold disabled:opacity-40"
          disabled={pending || !bot.name.trim()}
        >
          {pending ? "Saving…" : initial.name ? "Save" : "Create"}
        </button>
      </div>
      <div className={styles.preview}>
        <BotAvatar interactive bot={bot} size={108} />
      </div>
      <label>
        Name
        <input
          required
          maxLength={32}
          placeholder="Bot name"
          value={bot.name}
          onChange={(e) => set({ ...bot, name: e.target.value })}
        />
      </label>
      <fieldset>
        <legend>Shape</legend>
        <div>
          {botShapes.map((shape) => (
            <button
              type="button"
              key={shape}
              aria-label={shape}
              aria-pressed={bot.shape === shape}
              onClick={() => set({ ...bot, shape })}
            >
              <svg width={29} height={29} viewBox="0 0 40 40">
                <path d={shapePaths[shape]} fill={bot.color} />
              </svg>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Color</legend>
        <div>
          {botColors.map((color, i) => (
            <button
              key={color}
              type="button"
              aria-label={["Jade", "Violet", "Coral", "Sky", "Honey", "Rose"][i]}
              aria-pressed={color === bot.color}
              onClick={() => set({ ...bot, color })}
            >
              <span style={{ background: color }}>
                {color === bot.color && <Check size={16} />}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Accessory</legend>
        <div>
          {accessories.map((accessory) => (
            <button
              key={accessory}
              title={accessory}
              type="button"
              aria-label={accessory}
              aria-pressed={accessory === bot.accessory}
              onClick={() => set({ ...bot, accessory })}
            >
              <svg width={29} height={29} viewBox="0 0 40 40">
                <path
                  d={accessoryPaths[accessory] || "M10 30L30 10"}
                  transform={
                    accessory === "Bow"
                      ? "translate(-8 13)"
                      : accessory === "Cap" || accessory === "Sprout"
                        ? "translate(0 12)"
                        : accessory === "Headphones"
                          ? "translate(0 8)"
                          : undefined
                  }
                  stroke="currentColor"
                  fill="none"
                  strokeLinecap="round"
                  strokeWidth={2.2}
                />
              </svg>
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Role
        <input
          placeholder="What does this bot do?"
          maxLength={90}
          value={bot.role}
          onChange={(e) => set({ ...bot, role: e.target.value })}
        />
      </label>
      <label>
        Instructions
        <textarea
          rows={3}
          maxLength={2000}
          placeholder="How should it help you study?"
          value={bot.instructions}
          onChange={(e) => set({ ...bot, instructions: e.target.value })}
        />
      </label>
      <div className={styles.bar}>
        <label htmlFor="bot-delegation">
          {bot.id === "ava" ? "Delegate to specialists" : `Accept requests from ${owner.name}`}
        </label>
        <Switch
          id="bot-delegation"
          checked={bot.delegation}
          onCheckedChange={(delegation) => set({ ...bot, delegation })}
        />
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function BotSettings() {
  const { data } = useSettings();
  const [draft, edit] = useState<Bot>();
  const close = () => edit(undefined);
  return draft ? (
    <BotEditor initial={draft} onCancel={close} onSave={close} />
  ) : (
    <div className="px-4 md:px-0">
      {profiles(data?.settings).map((bot) => (
        <button className={styles.row} key={bot.id} onClick={() => edit(bot)}>
          <BotAvatar bot={bot} />
          <span className="flex-1">
            <strong>{bot.name}</strong>
            <small>{bot.role}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
      <button className={styles.row} onClick={() => edit(blankBot())}>
        <Plus size={17} />
        <span className="flex-1">New bot</span>
      </button>
    </div>
  );
}
