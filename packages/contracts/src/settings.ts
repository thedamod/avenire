/**
 * Settings - the signed-in user's preferences, account and usage, as shown on the
 * Settings page (desktop and mobile).
 */
import * as Schema from "effect/Schema";

import { ChatBot } from "./orchestration.ts";

export const botColors = [
  "#52BAA9",
  "#9566F2",
  "#FF9976",
  "#ABC4FF",
  "#F2C46D",
  "#ED88B9",
] as const;
export const botShapes = ["Pebble", "Block", "Bloom", "Drop"] as const;
export const accessories = ["None", "Glasses", "Headphones", "Sprout", "Bow", "Cap"] as const;
export const BotProfile = Schema.Struct({
  id: ChatBot,
  name: Schema.NonEmptyString.check(Schema.isMaxLength(32), Schema.isPattern(/\S/)),
  role: Schema.String.check(Schema.isMaxLength(90)),
  instructions: Schema.String.check(Schema.isMaxLength(2000)),
  color: Schema.Literals(botColors),
  shape: Schema.Literals(botShapes),
  accessory: Schema.Literals(accessories),
  delegation: Schema.Boolean,
});
export type BotProfile = typeof BotProfile.Type;
export const defaultBots: readonly BotProfile[] = [
  {
    id: "ava",
    name: "Ava",
    role: "Helps you study your notes and sources",
    color: "#52BAA9",
    shape: "Pebble",
    accessory: "None",
    instructions: "",
    delegation: true,
  },
  {
    id: "researcher",
    name: "Researcher",
    role: "Finds and compares sources",
    color: "#9566F2",
    shape: "Block",
    accessory: "None",
    instructions:
      "Compare original sources, cite supporting passages and flag gaps in the evidence.",
    delegation: true,
  },
];
export function profiles(settings?: Pick<UserSettings, "bots">): readonly BotProfile[] {
  const saved = settings?.bots ?? [];
  return [
    ...defaultBots.map((b) => saved.find((p) => p.id === b.id) ?? b),
    ...saved.filter((p) => p.id.startsWith("bot_")),
  ];
}
export function routineSpecialists(bots: readonly BotProfile[]) {
  return bots.some((b) => b.id === "ava" && b.delegation)
    ? bots.filter((b) => b.id !== "ava" && b.delegation)
    : [];
}

export const saveProfile = (settings: UserSettings, bot: BotProfile) => [
  ...(settings.bots ?? []).filter((p) => p.id !== bot.id),
  { ...bot, name: bot.name.trim(), role: bot.role.trim(), instructions: bot.instructions.trim() },
];

/** `HH:mm` in the user's time zone. */
export const ClockTime = Schema.String.check(Schema.isPattern(/^([01]\d|2[0-3]):[0-5]\d$/));

export const UserSettings = Schema.Struct({
  bots: Schema.optionalKey(Schema.Array(BotProfile)),
  studyDescription: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(200))),
  materialSources: Schema.optionalKey(
    Schema.Array(Schema.Literals(["lms", "pdf", "youtube", "notes", "other"])),
  ),
  /** Overnight results are ready by this time; drives the nightly-digest task's schedule. */
  resultsReadyBy: ClockTime,
  timeZone: Schema.String,
  /** Default for new Cloud tasks: propose changes for morning approval, or apply them. */
  fileChanges: Schema.Literals(["propose", "apply"]),
  /** Ruth proposes notebooks for Unfiled sources every night (no run quota). */
  sortUnfiledNightly: Schema.Boolean,
  /**
   * Capture reads page text and files (PDFs, Office documents) inside the user's browser, with
   * their own session, instead of the server fetching public URLs anonymously.
   */
  captureLoggedInPages: Schema.Boolean,
  /** What capture keeps when a page is behind a paywall. */
  paywalledPages: Schema.Literals(["title-abstract", "skip"]),
  notifications: Schema.Struct({
    morningReport: Schema.Boolean,
    needsYou: Schema.Boolean,
    runFailed: Schema.Boolean,
  }),
});
export type UserSettings = typeof UserSettings.Type;

export const UserSettingsPatch = Schema.Struct({
  bot: Schema.optionalKey(BotProfile),
  studyDescription: UserSettings.fields.studyDescription,
  materialSources: UserSettings.fields.materialSources,
  resultsReadyBy: Schema.optionalKey(ClockTime),
  timeZone: Schema.optionalKey(Schema.String.check(Schema.isMaxLength(100))),
  fileChanges: Schema.optionalKey(UserSettings.fields.fileChanges),
  sortUnfiledNightly: Schema.optionalKey(Schema.Boolean),
  captureLoggedInPages: Schema.optionalKey(Schema.Boolean),
  paywalledPages: Schema.optionalKey(UserSettings.fields.paywalledPages),
  notifications: Schema.optionalKey(
    Schema.Struct({
      morningReport: Schema.optionalKey(Schema.Boolean),
      needsYou: Schema.optionalKey(Schema.Boolean),
      runFailed: Schema.optionalKey(Schema.Boolean),
    }),
  ),
});
export type UserSettingsPatch = typeof UserSettingsPatch.Type;

/** First-login preferences share validation with ordinary settings updates. */
export const OnboardingPreferences = Schema.Struct({
  studyDescription: UserSettingsPatch.fields.studyDescription,
  materialSources: UserSettingsPatch.fields.materialSources,
  resultsReadyBy: UserSettingsPatch.fields.resultsReadyBy,
  timeZone: UserSettingsPatch.fields.timeZone,
  notifications: Schema.optionalKey(
    Schema.Struct({ morningReport: Schema.optionalKey(Schema.Boolean) }),
  ),
});
export type OnboardingPreferences = typeof OnboardingPreferences.Type;

export const OnboardingState = Schema.Struct({
  onboardingCompletedAt: Schema.NullOr(Schema.String),
  settings: UserSettings,
});
export type OnboardingState = typeof OnboardingState.Type;

export const AccountSession = Schema.Struct({
  id: Schema.String,
  current: Schema.Boolean,
  /** Short device label derived from the user agent, e.g. "Chrome on Windows". */
  device: Schema.String,
  lastActiveAt: Schema.String,
});
export type AccountSession = typeof AccountSession.Type;

export const Account = Schema.Struct({
  name: Schema.String,
  email: Schema.String,
  image: Schema.NullOr(Schema.String),
  /** Linked sign-in providers, e.g. "google", "credential". */
  providers: Schema.Array(Schema.String),
  sessions: Schema.Array(AccountSession),
});
export type Account = typeof Account.Type;

export const Usage = Schema.Struct({
  plan: Schema.Literals(["free", "pro"]),
  overnightRunsThisWeek: Schema.Int,
  overnightRunLimit: Schema.Int,
  /** Start of the next quota week (ISO). */
  resetsAt: Schema.String,
  storageBytes: Schema.Number,
  storageLimitBytes: Schema.Number,
});
export type Usage = typeof Usage.Type;

export const SettingsSnapshot = Schema.Struct({
  onboardingCompletedAt: Schema.NullOr(Schema.String),
  settings: UserSettings,
  account: Account,
  usage: Usage,
});
export type SettingsSnapshot = typeof SettingsSnapshot.Type;

/** Only the authenticated installation can change its Expo registration. */
export const MobileRegistration = Schema.Struct({
  token: Schema.NullOr(
    Schema.String.check(Schema.isPattern(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{8,200}\]$/)),
  ),
});
export type MobileRegistration = typeof MobileRegistration.Type;
