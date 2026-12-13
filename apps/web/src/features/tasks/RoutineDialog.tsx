"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { BotAvatar } from "../bots/BotAvatar";
import { useSettings } from "../settings/SettingsProvider";
import {
  botFor,
  delegationOptions,
  routineTitle,
  routineIdeas,
} from "@avenire/client-runtime/bots";
import type { ChatBot, CloudTask, FolderId } from "@avenire/contracts";
import { toast } from "sonner";
import { call } from "@avenire/client-runtime/rpc";
import { ScrollFade } from "@avenire/ui/components/scroll-fade";
import { Button } from "@avenire/ui/components/button";
import { Input } from "@avenire/ui/components/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@avenire/ui/components/select";
import { Switch } from "@avenire/ui/components/switch";
import { Textarea } from "@avenire/ui/components/textarea";
import { ResponsiveDialog } from "~/components/app";
import { TaskSourcesSelect } from "./TaskSourcesSelect";
import { TASK_OUTPUTS, readTaskOutputs, writeTaskOutputs, type TaskOutput } from "./task-outputs";
import { errorMessage, useApi, useQuery } from "~/lib/rpc";
import {
  READY_TIMES,
  formatClock,
  captureLabel,
  fromRules,
  fromSchedule,
  repeatLabel,
  toRules,
  toSchedule,
  type Repeat,
} from "@avenire/client-runtime/schedule";

export function RoutineDialog({
  botId = "ava",
  initialPrompt = "",
  open,
  onOpenChange,
  task,
  onSaved,
}: {
  botId?: ChatBot;
  initialPrompt?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: CloudTask | undefined;
  onSaved?: (task: CloudTask) => void;
}) {
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      title={task ? "Edit routine" : "New routine"}
      hideTitle
      className="flex max-h-[90dvh] flex-col overflow-hidden rounded-3xl sm:max-w-[490px]"
    >
      <ScheduleForm
        botId={task?.botId ?? botId}
        initialPrompt={initialPrompt}
        task={task}
        onClose={() => onOpenChange(false)}
        onSaved={onSaved}
      />
    </ResponsiveDialog>
  );
}

/** Mounted only while open, so every open starts from `task`. */
function ScheduleForm({
  botId,
  initialPrompt,
  task,
  onClose,
  onSaved,
}: {
  botId: ChatBot;
  initialPrompt: string;
  task: CloudTask | undefined;
  onClose: () => void;
  onSaved: ((task: CloudTask) => void) | undefined;
}) {
  const api = useApi();
  const settings = useSettings().data?.settings;
  const bot = botFor(botId, settings);
  const [timingChanged, changeTiming] = useState(false);
  const [sourcesChanged, changeSources] = useState(false);
  const folders = useQuery((client) => client["library.listFolders"](), "schedule-folders");
  const [delegate, setDelegate] = useState(task?.delegateTo ?? "auto");
  const delegates = delegationOptions(settings);
  const canDelegate = botId === "ava" && !task?.builtin && bot.delegation;
  const selected = delegates.find((option) => option.value === delegate);
  const [initial] = useState(() => ({
    ...(task
      ? fromSchedule(task.schedule)
      : { repeat: "weeknights" as Repeat, readyBy: undefined }),
    ...(task ? fromRules(task.preHydration) : { folderIds: [] as FolderId[], captures: true }),
  }));
  const [title, setTitle] = useState(task?.title ?? "");
  const [brief] = useState(() => readTaskOutputs(task?.prompt ?? initialPrompt));
  const [prompt, setPrompt] = useState(brief.instructions);
  const [outputs, setOutputs] = useState<TaskOutput[]>(brief.outputs);
  const [repeat, setRepeat] = useState<Repeat>(initial.repeat);
  const [customTime, setReadyBy] = useState(initial.readyBy);
  const readyBy = customTime ?? settings?.resultsReadyBy ?? "07:00";
  const [folderIds, setFolderIds] = useState<FolderId[]>(initial.folderIds);
  const [captures, setCaptures] = useState(initial.captures);
  const [email, setEmail] = useState(task?.delivery.email ?? false);
  const [keepWorkspace, setKeepWorkspace] = useState((task?.workspace ?? "keep") === "keep");
  const [busy, setBusy] = useState(false);

  const savedPrompt = writeTaskOutputs(prompt, outputs);
  const valid = prompt.trim().length > 0 && savedPrompt.length > 0 && savedPrompt.length <= 20_000;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const input = {
      ...(canDelegate && selected ? { delegateTo: delegate === "auto" ? null : delegate } : {}),
      title: routineTitle(title, prompt),
      prompt: savedPrompt,
      schedule: task && !timingChanged ? task.schedule : toSchedule(repeat, readyBy),
      timeZone:
        task && !timingChanged
          ? task.timeZone
          : Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      preHydration:
        task && !sourcesChanged
          ? task.preHydration
          : toRules(folderIds, captures, task?.preHydration),
      delivery: { email },
      workspace: keepWorkspace ? ("keep" as const) : ("delete" as const),
    };
    try {
      const saved = task
        ? await call(api, (client) => client["cloud.updateTask"]({ taskId: task.id, patch: input }))
        : await call(api, (client) =>
            client["cloud.createTask"]({ ...input, botId, enabled: true }),
          );
      toast(
        task
          ? "Routine updated"
          : `Scheduled · ${repeatLabel(repeat).toLowerCase()}, ready by ${formatClock(readyBy)}`,
      );
      onClose();
      onSaved?.(saved);
    } catch (cause) {
      toast.error(`Couldn't schedule it: ${errorMessage(cause)}`);
    } finally {
      setBusy(false);
    }
  }

  const activeFolders = (folders.data ?? []).filter((folder) => folder.archivedAt === null);
  const label = "text-[13px] font-medium";

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-col">
      <ScrollFade className="min-h-0 overflow-y-auto">
        <div className="flex flex-col gap-5 px-5 pt-4 pb-1 md:px-6 md:pt-6">
          <header className="flex items-center gap-3 pr-8">
            <BotAvatar bot={bot} size={40} />
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold">{task ? "Edit routine" : "New routine"}</h2>
              <p className="truncate text-[13px] text-muted-foreground">
                {bot.name}
                {canDelegate ? " · " + (selected?.label ?? "Specialist unavailable") : ""}
              </p>
            </div>
          </header>
          <div>
            <Textarea
              aria-label="Routine instructions"
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={20000}
              placeholder={`What should ${bot.name} do for you?`}
              className="min-h-24 max-h-48 resize-none overflow-y-auto rounded-none border-0 bg-transparent p-0 text-base leading-6 shadow-none focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
            />
            {!prompt && !task && (
              <div className="flex flex-wrap gap-2">
                {routineIdeas.map((idea) => (
                  <button
                    type="button"
                    key={idea.label}
                    onClick={() => setPrompt(idea.prompt)}
                    className="rounded-lg bg-surface-3 px-3.5 py-2 text-[13px] hover:bg-hover"
                  >
                    {idea.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-2">
              <span className={label}>Repeat</span>
              <Select
                value={repeat}
                onValueChange={(value) => {
                  changeTiming(true);
                  setRepeat(value as Repeat);
                }}
              >
                <SelectTrigger className="h-11 md:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(["tonight", "nightly", "weeknights"] as const).map((value) => (
                    <SelectItem key={value} value={value}>
                      {repeatLabel(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-2">
              <span className={label}>Ready by</span>
              <Select
                value={readyBy}
                onValueChange={(value) => {
                  changeTiming(true);
                  setReadyBy(value);
                }}
              >
                <SelectTrigger className="h-11 md:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...READY_TIMES, readyBy])].sort().map((value) => (
                    <SelectItem key={value} value={value}>
                      {formatClock(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          <fieldset className="min-w-0">
            <legend className={`${label} mb-2`}>Sources</legend>
            <TaskSourcesSelect
              folders={activeFolders}
              folderIds={folderIds}
              captureText={captureLabel(task?.preHydration)}
              captures={captures}
              onFolderIdsChange={(ids) => {
                changeSources(true);
                setFolderIds(ids);
              }}
              onCapturesChange={(value) => {
                changeSources(true);
                setCaptures(value);
              }}
              loading={folders.data === undefined && !folders.error}
              error={!!folders.error}
            />
          </fieldset>
          <details className="group border-t border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm">
              More options
              <ChevronDown size={16} className="group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-4">
              {canDelegate && (
                <div className="flex flex-col gap-2">
                  <span className={label}>Delegation</span>
                  <Select value={delegate} onValueChange={setDelegate}>
                    <SelectTrigger aria-label="Delegation" className="h-11 w-full md:h-9">
                      <SelectValue>{selected?.label ?? "Specialist unavailable"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {delegates.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {delegate !== "ava" && (
                    <span className="text-xs text-muted-foreground">
                      {bot.name} takes over if the specialist is busy.
                    </span>
                  )}
                </div>
              )}
              <label className={label}>
                Routine name
                <Input
                  className="mt-2"
                  maxLength={200}
                  value={title}
                  placeholder={prompt ? routineTitle("", prompt) : "Optional"}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <fieldset>
                <legend className={label}>Include in the report</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TASK_OUTPUTS.map((output) => (
                    <button
                      type="button"
                      key={output}
                      aria-pressed={outputs.includes(output)}
                      className="rounded-lg border border-border px-3 py-2 text-[13px] aria-pressed:border-ruth-line aria-pressed:bg-ruth-tint aria-pressed:text-ruth-text"
                      onClick={() =>
                        setOutputs((current) =>
                          current.includes(output)
                            ? current.filter((x) => x !== output)
                            : [...current, output],
                        )
                      }
                    >
                      {output}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center justify-between text-sm">
                Email me the report
                <Switch checked={email} onCheckedChange={setEmail} />
              </label>
              <label className="flex items-center justify-between text-sm">
                Keep workspace between runs
                <Switch checked={keepWorkspace} onCheckedChange={setKeepWorkspace} />
              </label>
            </div>
          </details>
        </div>
      </ScrollFade>
      <div className="shrink-0 px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] md:px-6 md:pb-6">
        {savedPrompt.length > 20000 && (
          <p role="alert">Instructions and outputs exceed 20,000 characters.</p>
        )}
        <Button type="submit" className="w-full" size="xl" shape="pill" disabled={busy || !valid}>
          {busy ? "Saving…" : task ? "Save changes" : "Create routine"}
        </Button>
      </div>
    </form>
  );
}
