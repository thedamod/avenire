"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SettingsSnapshot, UserSettings, UserSettingsPatch } from "@avenire/contracts";
import { call, invalidateLibrary } from "@avenire/client-runtime/rpc";
import { createAvenireAuthClient } from "@avenire/auth/client";
import {
  ChevronRight,
  ArrowLeft,
  CircleUserRound,
  Bell,
  ScanLine,
  Shapes,
  Moon,
  ChartPie,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@avenire/ui/components/alert-dialog";
import { Avatar, AvatarFallback } from "@avenire/ui/components/avatar";
import { Button, buttonVariants } from "@avenire/ui/components/button";
import { Input } from "@avenire/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@avenire/ui/components/select";
import { CaptureShortcutKeys } from "~/features/capture/CaptureShortcutKeys";
import { Skeleton } from "@avenire/ui/components/skeleton";
import { Switch } from "@avenire/ui/components/switch";
import { BotSettings } from "../bots/BotEditor";
import { cn } from "@avenire/ui/lib/utils";
import { PageColumn, PageHeader } from "~/components/app";
import { errorMessage, useApi } from "~/lib/rpc";
import { useSettings } from "./SettingsProvider";
import { Row, Section, UsageRow } from "./settings-ui";

const SECTIONS = [
  { id: "account", label: "Account", icon: CircleUserRound },
  { id: "bots", label: "Bots", icon: Shapes },
  { id: "plan", label: "Plan and usage", icon: ChartPie },
  { id: "overnight", label: "Overnight runs", icon: Moon },
  { id: "capture", label: "Capture", icon: ScanLine },
  { id: "notifications", label: "Notifications", icon: Bell },
] as const;

const READY_TIMES = Array.from({ length: 13 }, (_, index) => {
  const minutes = 5 * 60 + index * 30;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${minutes % 60 === 0 ? "00" : "30"}`;
});

function clockLabel(value: string): string {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  const hour = hours % 12 === 0 ? 12 : hours % 12;
  return `${hour}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

function formatBytes(bytes: number, unitOf = bytes): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let index = 0;
  let reference = unitOf;
  while (reference >= 1024 && index < units.length - 1) {
    reference /= 1024;
    index += 1;
  }
  const value = bytes / 1024 ** index;
  return `${Number.isInteger(value) ? value : value.toFixed(1)} ${units[index]}`;
}

const PROVIDER_LABELS: Record<string, string> = {
  google: "Google",
  credential: "Email and password",
  github: "GitHub",
  apple: "Apple",
};

function merge(settings: UserSettings, patch: UserSettingsPatch): UserSettings {
  return {
    ...settings,
    ...patch,
    notifications: { ...settings.notifications, ...patch.notifications },
  } as UserSettings;
}

export function SettingsPage() {
  const api = useApi();
  const { data, error, loading, refetch, setData } = useSettings();
  const [detail, setDetail] = useState(false);
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    const sync = () => {
      const section = SECTIONS.find((s) => "#" + s.id === window.location.hash);
      if (section) {
        setActive(section.id);
        setDetail(true);
      }
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  /** Applies a patch immediately; on failure reloads the server's copy and toasts. */
  const save = useCallback(
    async (patch: UserSettingsPatch) => {
      setData((previous) =>
        previous ? { ...previous, settings: merge(previous.settings, patch) } : previous,
      );
      try {
        const settings = await call(api, (client) => client["settings.update"](patch));
        setData((previous) => (previous ? { ...previous, settings } : previous));
      } catch (cause) {
        void refetch();
        toast.error(`Couldn't save: ${errorMessage(cause)}`);
      }
    },
    [api, refetch, setData],
  );

  // Overnight runs follow the browser's time zone; tell the server once if it differs.
  const zoneSynced = useRef(false);
  useEffect(() => {
    if (!data || zoneSynced.current) return;
    zoneSynced.current = true;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone && zone !== data.settings.timeZone) void save({ timeZone: zone });
  }, [data, save]);

  return (
    <div className="min-h-dvh pb-[max(48px,env(safe-area-inset-bottom))]">
      <PageHeader title="Settings" />
      <PageColumn width={880} className="md:pt-6">
        <h1 className="hidden px-0 pb-[18px] text-2xl leading-[30px] font-semibold md:block">
          Settings
        </h1>
        <div className="md:flex md:items-start md:gap-[56px]">
          <nav
            aria-label="Settings sections"
            className={cn(
              "mt-4 flex flex-col gap-1 md:mt-0 md:w-[200px] md:shrink-0",
              detail && "max-md:hidden",
            )}
          >
            {SECTIONS.map((section) => (
              <button
                key={section.id}
                type="button"
                aria-current={active === section.id ? "true" : undefined}
                onClick={() => {
                  setActive(section.id);
                  setDetail(true);
                }}
                className={cn(
                  "flex items-center gap-3 h-14 md:h-10 rounded-xl px-3 text-left md:text-[14px] transition-colors",
                  active === section.id
                    ? "md:bg-surface-3 text-foreground"
                    : "md:text-foreground-soft hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <section.icon size={18} />
                {section.label}
                <ChevronRight className="ml-auto md:hidden" size={16} />
              </button>
            ))}
            <Link
              href="/trash"
              className="flex items-center gap-3 h-14 md:h-10 rounded-xl px-3 md:text-sm md:text-foreground-soft hover:bg-surface-2"
            >
              <Trash2 size={18} />
              Trash
            </Link>
          </nav>

          <div className={cn("min-w-0 flex-1 md:-mt-[34px]", !detail && "max-md:hidden")}>
            <button
              className="flex items-center gap-2 pt-4 text-sm md:hidden"
              onClick={() => setDetail(false)}
            >
              <ArrowLeft size={17} />
              All settings
            </button>
            {data ? (
              <Content
                active={active}
                snapshot={data}
                save={save}
                reload={() => invalidateLibrary(api, ["settings"])}
                setData={setData}
              />
            ) : error && !loading ? (
              <div className="flex flex-col items-center gap-3 py-24 text-center text-[13.5px] text-muted-foreground">
                <p>Couldn't load settings. {errorMessage(error)}</p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : (
              <SettingsSkeleton />
            )}
          </div>
        </div>
      </PageColumn>
    </div>
  );
}

function Content({
  active,
  snapshot,
  save,
  reload,
  setData,
}: {
  active: string;
  snapshot: SettingsSnapshot;
  save: (patch: UserSettingsPatch) => Promise<void>;
  reload: () => void;
  setData: (data: SettingsSnapshot) => void;
}) {
  const { settings, account, usage } = snapshot;
  const bridge = typeof window === "undefined" ? undefined : window.avenire;
  const readyTimes = READY_TIMES.includes(settings.resultsReadyBy)
    ? READY_TIMES
    : [...READY_TIMES, settings.resultsReadyBy].sort();
  const resetDay = new Date(usage.resetsAt).toLocaleDateString(undefined, { weekday: "long" });

  return (
    <>
      {active === "bots" && (
        <Section id="bots" title="Bots">
          <BotSettings />
        </Section>
      )}
      {active === "account" && (
        <Section id="account" title="Account" className="md:pt-[34px]">
          <ProfileRow snapshot={snapshot} setData={setData} reload={reload} />
          <Row
            title="Sign-in"
            description={
              account.providers
                .map((provider) => PROVIDER_LABELS[provider] ?? provider)
                .join(", ") || undefined
            }
          />
          <DevicesRow account={account} reload={reload} />
          <SignOutRow />
        </Section>
      )}

      {active === "plan" && (
        <Section
          id="plan"
          title="Plan and usage"
          note={
            <span className="md:hidden">Resets {resetDay}. Chats and capture are unlimited.</span>
          }
        >
          <Row title={usage.plan === "pro" ? "Pro" : "Student · free"} />
          <UsageRow
            label="Overnight runs this week"
            value={`${usage.overnightRunsThisWeek} of ${usage.overnightRunLimit}`}
            percent={
              usage.overnightRunLimit > 0
                ? (usage.overnightRunsThisWeek / usage.overnightRunLimit) * 100
                : 0
            }
            hint={`Resets ${resetDay}. Chats and capture are unlimited.`}
          />
          <UsageRow
            label="Storage"
            value={`${formatBytes(usage.storageBytes, usage.storageLimitBytes)} of ${formatBytes(usage.storageLimitBytes)}`}
            percent={
              usage.storageLimitBytes > 0 ? (usage.storageBytes / usage.storageLimitBytes) * 100 : 0
            }
          />
        </Section>
      )}

      {active === "overnight" && (
        <Section id="overnight" title="Overnight runs">
          <Row title="Have results ready by" description={settings.timeZone}>
            <Choice
              label="Have results ready by"
              value={settings.resultsReadyBy}
              options={readyTimes.map((time) => ({ value: time, label: clockLabel(time) }))}
              onChange={(resultsReadyBy) => void save({ resultsReadyBy })}
            />
          </Row>
          <Row title="Sort Unfiled sources every night">
            <Toggle
              label="Sort Unfiled sources every night"
              checked={settings.sortUnfiledNightly}
              onChange={(sortUnfiledNightly) => void save({ sortUnfiledNightly })}
            />
          </Row>
        </Section>
      )}

      {active === "capture" && (
        <Section id="capture" title="Capture">
          {bridge && (
            <Row title="Capture shortcut">
              <CaptureShortcutKeys />
            </Row>
          )}
          <Row title="Capture pages you're logged into">
            <Toggle
              label="Capture pages you're logged into"
              checked={settings.captureLoggedInPages}
              onChange={(captureLoggedInPages) => void save({ captureLoggedInPages })}
            />
          </Row>
          <Row title="Paywalled pages">
            <Choice
              label="Paywalled pages"
              value={settings.paywalledPages}
              options={[
                { value: "title-abstract", label: "Title and abstract" },
                { value: "skip", label: "Skip" },
              ]}
              onChange={(paywalledPages) => void save({ paywalledPages })}
            />
          </Row>
        </Section>
      )}

      {active === "notifications" && (
        <Section id="notifications" title="Notifications">
          <Row title="Morning report">
            <Toggle
              label="Morning report"
              checked={settings.notifications.morningReport}
              onChange={(morningReport) => void save({ notifications: { morningReport } })}
            />
          </Row>
          <Row title="Requests for input">
            <Toggle
              label="Requests for input"
              checked={settings.notifications.needsYou}
              onChange={(needsYou) => void save({ notifications: { needsYou } })}
            />
          </Row>
          <Row title="Run failed">
            <Toggle
              label="Run failed"
              checked={settings.notifications.runFailed}
              onChange={(runFailed) => void save({ notifications: { runFailed } })}
            />
          </Row>
        </Section>
      )}
    </>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger
        size="sm"
        aria-label={label}
        className="w-auto max-md:h-11 max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:text-[15px] max-md:text-foreground-soft"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <Switch
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      className="max-md:origin-right max-md:scale-[1.35]"
    />
  );
}

function ProfileRow({
  snapshot,
  setData,
  reload,
}: {
  snapshot: SettingsSnapshot;
  setData: (data: SettingsSnapshot) => void;
  reload: () => void;
}) {
  const api = useApi();
  const { account } = snapshot;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.name);
  const initials =
    account.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || account.email[0]?.toUpperCase();

  async function submit() {
    const next = name.trim();
    setEditing(false);
    if (!next || next === account.name) return;
    setData({ ...snapshot, account: { ...account, name: next } });
    try {
      await call(api, (client) => client["settings.updateProfile"]({ name: next }));
      reload();
    } catch (cause) {
      setData(snapshot);
      toast.error(`Couldn't update your name: ${errorMessage(cause)}`);
    }
  }

  return (
    <div className="flex min-h-[60px] items-center gap-3 px-4 py-2 md:min-h-[64px] md:px-0 md:py-3">
      <Avatar className="size-10 md:size-9">
        <AvatarFallback className="bg-[#242424] text-sm font-semibold md:text-[13px]">
          {initials}
        </AvatarFallback>
      </Avatar>
      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Input
            autoFocus
            value={name}
            maxLength={100}
            aria-label="Name"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setEditing(false);
            }}
            className="h-9 max-w-xs rounded-lg bg-surface-3 text-[13.5px]"
          />
          <Button type="submit" size="default">
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </form>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-base leading-[21px] md:text-[13.5px] md:leading-5 md:font-semibold">
              {account.name}
            </span>
            <span className="truncate text-[13px] leading-[17px] text-muted-foreground md:text-[12.5px]">
              {account.email}
            </span>
          </div>
          <Button
            variant="ghost"
            className="max-md:h-11"
            onClick={() => {
              setName(account.name);
              setEditing(true);
            }}
          >
            Edit
          </Button>
        </>
      )}
    </div>
  );
}

function DevicesRow({
  account,
  reload,
}: {
  account: SettingsSnapshot["account"];
  reload: () => void;
}) {
  const api = useApi();
  const [confirming, setConfirming] = useState(false);
  const others = account.sessions.filter((session) => !session.current);
  // One label per device kind: "Chrome on Linux (this one) · Safari on iPhone ×2".
  const current = account.sessions.find((session) => session.current)?.device;
  const counts = new Map<string, number>();
  for (const session of account.sessions)
    counts.set(session.device, (counts.get(session.device) ?? 0) + 1);
  const labels = [...counts].map(([device, count]) => {
    if (device !== current) return count > 1 ? `${device} ×${count}` : device;
    return count > 1 ? `${device} (this one) ×${count}` : `${device} (this one)`;
  });

  return (
    <>
      <Row title="Devices" description={labels.join(" · ") || undefined}>
        {others.length > 0 ? (
          <Button variant="ghost" className="max-md:h-11" onClick={() => setConfirming(true)}>
            Sign out everywhere
          </Button>
        ) : null}
      </Row>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out everywhere?</AlertDialogTitle>
            <AlertDialogDescription>
              Every other device will be signed out. You'll stay signed in here.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                setConfirming(false);
                call(api, (client) => client["settings.signOutOtherSessions"]())
                  .then(() => {
                    toast("Signed out of your other devices");
                    reload();
                  })
                  .catch((cause: unknown) =>
                    toast.error(`Couldn't sign out: ${errorMessage(cause)}`),
                  );
              }}
            >
              Sign out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SignOutRow({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      const result = await createAvenireAuthClient(window.location.origin).signOut();
      if (result.error) throw new Error(result.error.message ?? "Could not sign out.");
      window.location.assign("/sign-in");
    } catch (cause) {
      setPending(false);
      toast.error(`Couldn't sign out: ${errorMessage(cause)}`);
    }
  }

  return (
    <Row
      title={
        <span className="max-md:flex max-md:h-12 max-md:items-center max-md:px-4 max-md:text-destructive">
          Sign out
        </span>
      }
      className={cn("relative max-md:p-0", className)}
    >
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() => void signOut()}
        className="max-md:absolute max-md:inset-0 max-md:size-full max-md:opacity-0"
      >
        Sign out
      </Button>
    </Row>
  );
}

function SettingsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3 pt-6">
      {[3, 3, 3, 3].map((rows, group) => (
        <div key={group} className="flex flex-col gap-2 pt-4">
          <Skeleton className="h-4 w-32" />
          <div className="flex flex-col rounded-[10px] bg-surface-2 md:rounded-none md:bg-transparent">
            {Array.from({ length: rows }, (_, row) => (
              <div
                key={row}
                className="flex min-h-[60px] items-center justify-between px-4 md:min-h-[64px] md:px-0"
              >
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-64 max-w-[60vw]" />
                </div>
                <Skeleton className="h-8 w-24" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
