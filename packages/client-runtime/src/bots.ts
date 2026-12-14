import {
  RoutineRequest,
  defaultBots,
  profiles,
  routineSpecialists,
  type BotProfile,
  type CloudRun,
  type CloudTask,
  type RuthThread,
  type UserSettings,
} from "@avenire/contracts";

import * as Schema from "effect/Schema";

export type Bot = BotProfile;
export const botFor = (id?: string, settings?: UserSettings) =>
  profiles(settings).find((b) => b.id === (id ?? "ava")) ?? defaultBots[0]!;
export function delegationOptions(settings?: UserSettings) {
  const bots = profiles(settings);
  return [
    { value: "auto", label: "Automatic" },
    { value: "ava", label: (bots.find((bot) => bot.id === "ava")?.name ?? "Ava") + " only" },
    ...routineSpecialists(bots).map((bot) => ({ value: bot.id, label: bot.name })),
  ];
}
export const newBot = (suffix: string): Bot => ({
  ...defaultBots[1]!,
  id: "bot_" + suffix,
  name: "",
  role: "",
  instructions: "",
  shape: "Bloom",
  color: "#FF9976",
  accessory: "Glasses",
});
export const shapePaths = {
  Pebble: "M34 10C40 17 37 30 29 35C21 40 9 36 5 28C1 19 6 9 14 5C22 1 30 4 34 10Z",
  Block: "M9 6L25 3Q32 2 34 10L37 25Q38 32 30 34L14 37Q7 38 5 31L2 15Q1 8 9 6Z",
  Bloom:
    "M20 6C28 -1 37 6 34 15C43 20 38 31 31 31C29 40 18 41 14 35C4 38 -1 27 5 21C-1 12 8 3 14 7Q17 3 20 6Z",
  Drop: "M20 2C25 2 37 17 37 24C37 43 3 43 3 24C3 16 15 2 20 2Z",
} as const;
export const accessoryPaths = {
  None: "",
  Glasses:
    "M19 21a6 6 0 1 1-12 0a6 6 0 1 1 12 0M33 21a6 6 0 1 1-12 0a6 6 0 1 1 12 0M19 20h2M7 20H4M33 20h3",
  Headphones: "M3 21C1 -3 39 -3 37 21",
  Sprout: "M20 10Q19 5 23 3M20 7C15 8 12 5 12 2Q18 1 20 7M21 5Q24 -1 29 1Q28 6 21 5Z",
  Bow: "M27 9Q17 10 21 3Q25 3 27 7Q30 1 34 3Q37 10 29 9L28 11Z",
  Cap: "M7 12C8 0 28 -2 32 9L7 12Q21 14 38 10L32 9M18 4Q24 4 25 10",
};

// Anchor the ear cups to the silhouette at eye level and keep hats on the crown.
export function adornment(bot: Bot) {
  const { accessory, shape } = bot;
  const drop = shape === "Drop";
  const dark = "#201c26";
  const ink = bot.color === "#FF9976" ? "#523156" : dark;
  const fill =
    accessory === "Sprout"
      ? "#a7dc82"
      : accessory === "Bow"
        ? "#ff94ab"
        : accessory === "Cap"
          ? "#6973bf"
          : "none";
  const d =
    accessory === "Headphones" && drop ? "M5 22C5 -4 35 -4 35 22" : accessoryPaths[accessory];
  const cups = accessory === "Headphones" ? (drop ? "M5 19v7M35 19v7" : "M3 19v7M37 19v7") : "";
  const transform =
    accessory === "Bow" && drop
      ? "translate(-3 3)"
      : accessory === "Sprout" && shape === "Bloom"
        ? "translate(-2 2)"
        : accessory === "Cap" && drop
          ? "translate(0 -1)"
          : "translate(0 0)";
  return { d, fill, ink, cups, transform };
}
export const busyEyes = "M10 22Q13 16 16 22M24 22Q27 16 30 22";
export function botActivity(
  bot: Bot,
  threads: readonly RuthThread[] = [],
  tasks: readonly CloudTask[] = [],
  runs: readonly CloudRun[] = [],
  bots: readonly BotProfile[] = defaultBots,
) {
  const owns = (item: { botId?: string }) => (item.botId ?? "ava") === bot.id;
  const chats = threads.filter((t) => t.kind === "chat" && owns(t));
  const routines = tasks.filter(owns);
  // Ava retains the routine and the live session remains visible after a handoff.
  const ownedIds = new Set(routines.map((task) => task.id));
  const sessions = runs.filter((run) => owns(run) || ownedIds.has(run.taskId));
  const runDetail = (run: CloudRun, detail: string) => {
    if (owns(run)) return detail;
    const executor = bots.find((profile) => profile.id === run.botId);
    return `${executor?.name ?? "Specialist"} · ${detail}`;
  };
  const active = sessions.find((run) => run.status === "running" || run.status === "provisioning");
  const history = [
    ...chats.map((thread) => ({
      kind: "chat" as const,
      thread,
      title: thread.title,
      detail: thread.preview || "New chat",
      at: thread.lastMessageAt ?? thread.updatedAt,
    })),
    ...sessions.map((run) => ({
      kind: "run" as const,
      run,
      title: run.taskTitle,
      detail: runDetail(run, run.summary || run.error || run.status),
      at: run.finishedAt ?? run.startedAt ?? run.scheduledFor,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { chats, routines, sessions, active, history, runDetail };
}

export const routineIdeas = [
  {
    label: "Recap",
    prompt: "Summarize my latest captures and highlight what I should review next.",
  },
  {
    label: "Quiz",
    prompt: "Make a short practice quiz from my latest notes, with answers at the end.",
  },
  {
    label: "Compare",
    prompt: "Compare my latest sources. Cite the key findings and flag any disagreements.",
  },
];

export function routineTitle(name: string, prompt: string) {
  const firstLine =
    prompt
      .trim()
      .split(/[\n.!?]/, 1)[0]
      ?.trim() || "Study routine";
  return (
    name.trim() || (firstLine.length > 72 ? firstLine.slice(0, 71).trimEnd() + "…" : firstLine)
  );
}

export function routineApproval(input: unknown) {
  if (!Schema.is(RoutineRequest)(input)) return { label: "Routine", detail: "Invalid schedule" };
  const cadence = { tonight: "Once", nightly: "Every day", weeknights: "Mon–Fri" }[input.repeat];
  const sources = {
    captures: "Captures from the last 24 hours",
    selection: "Selected files and notebooks",
    none: "No attached sources",
  }[input.sources];
  return {
    label: input.title,
    detail: `${cadence} · ready by ${input.readyBy} (${input.timeZone}) · ${sources}\n${input.prompt}`,
  };
}
