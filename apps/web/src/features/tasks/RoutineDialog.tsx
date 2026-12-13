"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { BotAvatar } from "../bots/BotAvatar";
import { useSettings } from "../settings/SettingsProvider";
import { routineIdeas } from "@avenire/client-runtime/bots";
import type { ChatBot, CloudTask } from "@avenire/contracts";
import { toast } from "sonner";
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
import {
  TASK_OUTPUTS,
  routineDraft,
  routineForm,
  toggleChoice,
} from "@avenire/client-runtime/routine";
import { errorMessage, useApi, useQuery } from "~/lib/rpc";
import {
  READY_TIMES,
  formatClock,
  captureLabel,
  repeatLabel,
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
  const folders = useQuery((client) => client["library.listFolders"](), "schedule-folders");
  const [draft, setDraft] = useState(() => routineDraft(task, initialPrompt));
  const edit = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  const { instructions, outputs, repeat, folderIds, captures } = draft;
  const form = routineForm(draft, botId, settings, task);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.valid || busy) return;
    setBusy(true);
    try {
      const saved = await form.save(api);
      toast(
        task
          ? "Routine updated"
          : `Scheduled · ${repeatLabel(repeat).toLowerCase()}, ready by ${formatClock(form.readyBy)}`,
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
            <BotAvatar bot={form.bot} size={40} />
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold">{task ? "Edit routine" : "New routine"}</h2>
              <p className="truncate text-[13px] text-muted-foreground">
                {form.bot.name}
                {form.canDelegate ? " · " + form.delegateLabel : ""}
              </p>
            </div>
          </header>
          <div>
            <Textarea
              aria-label="Routine instructions"
              autoFocus
              value={instructions}
              onChange={(e) => edit({ instructions: e.target.value })}
              maxLength={20000}
              placeholder={`What should ${form.bot.name} do for you?`}
              className="min-h-24 max-h-48 resize-none overflow-y-auto rounded-none border-0 bg-transparent p-0 text-base leading-6 shadow-none focus-visible:ring-0 md:text-[16px] dark:bg-transparent"
            />
            {!instructions && !task && (
              <div className="flex flex-wrap gap-2">
                {routineIdeas.map((idea) => (
                  <button
                    type="button"
                    key={idea.label}
                    onClick={() => edit({ instructions: idea.prompt })}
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
                onValueChange={(value) => edit({ repeat: value as Repeat, scheduleChanged: true })}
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
                value={form.readyBy}
                onValueChange={(value) => edit({ readyBy: value, scheduleChanged: true })}
              >
                <SelectTrigger className="h-11 md:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...READY_TIMES, form.readyBy])].sort().map((value) => (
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
              onFolderIdsChange={(folderIds) => edit({ folderIds, scopeChanged: true })}
              onCapturesChange={(captures) => edit({ captures, scopeChanged: true })}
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
              {form.canDelegate && (
                <div className="flex flex-col gap-2">
                  <span className={label}>Delegation</span>
                  <Select value={draft.delegate} onValueChange={(delegate) => edit({ delegate })}>
                    <SelectTrigger aria-label="Delegation" className="h-11 w-full md:h-9">
                      <SelectValue>{form.delegateLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {form.delegates.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {draft.delegate !== "ava" && (
                    <span className="text-xs text-muted-foreground">
                      {form.bot.name} takes over if the specialist is busy.
                    </span>
                  )}
                </div>
              )}
              <label className={label}>
                Routine name
                <Input
                  className="mt-2"
                  maxLength={200}
                  value={draft.title}
                  placeholder={form.placeholder}
                  onChange={(e) => edit({ title: e.target.value })}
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
                      onClick={() => edit({ outputs: toggleChoice(outputs, output) })}
                    >
                      {output}
                    </button>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center justify-between text-sm">
                Email me the report
                <Switch checked={draft.email} onCheckedChange={(email) => edit({ email })} />
              </label>
              <label className="flex items-center justify-between text-sm">
                Keep workspace between runs
                <Switch
                  checked={draft.keepWorkspace}
                  onCheckedChange={(keepWorkspace) => edit({ keepWorkspace })}
                />
              </label>
            </div>
          </details>
        </div>
      </ScrollFade>
      <div className="shrink-0 px-5 pt-4 pb-[max(20px,env(safe-area-inset-bottom))] md:px-6 md:pb-6">
        {form.prompt.length > 20000 && (
          <p role="alert">Instructions and outputs exceed 20,000 characters.</p>
        )}
        <Button
          type="submit"
          className="w-full"
          size="xl"
          shape="pill"
          disabled={busy || !form.valid}
        >
          {busy ? "Saving…" : task ? "Save changes" : "Create routine"}
        </Button>
      </div>
    </form>
  );
}
