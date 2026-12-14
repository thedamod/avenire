"use client";

import { DesktopView } from "./DesktopView";
import { botActivity, botFor, type Bot } from "@avenire/client-runtime/bots";
import { call, invalidate } from "@avenire/client-runtime/rpc";
import type { ChatBot, RuthThread, FolderId } from "@avenire/contracts";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@avenire/ui/components/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@avenire/ui/components/popover";
import {
  Shapes,
  ArrowLeft,
  Notebook,
  StickyNote,
  Files,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  House,
  ListFilter,
  Menu,
  MessageCircle,
  Monitor,
  Plus,
  Search,
  Settings,
  SquarePen,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { errorMessage, useApi } from "~/lib/rpc";
import { runHref, useActivityData, useCloudTasks } from "../tasks/activity";
import { RoutineDialog } from "../tasks/RoutineDialog";
import { describeSchedule } from "@avenire/client-runtime/schedule";
import styles from "./bots.module.css";

import { profiles } from "@avenire/contracts";
import { useSettings } from "../settings/SettingsProvider";
import { BotAvatar as Avatar } from "./BotAvatar";
import { blankBot, BotEditor } from "./BotEditor";

type Page =
  | "Bots"
  | "Bot details"
  | "Activity"
  | "Routines"
  | "Computer"
  | "Edit bot"
  | "New bot"
  | "Navigation";
type Props = {
  thread?: RuthThread | undefined;
  folderId?: FolderId | undefined;
  mode: "desktop" | "phone" | "drawer" | "home";
};

export function BotMenu({ thread, folderId, mode }: Props) {
  const settings = useSettings().data?.settings;
  const active = botFor(thread?.botId, settings);
  const first =
    mode === "drawer" ? "Navigation" : mode === "desktop" || mode === "home" ? "Bots" : "Activity";
  const [page, setPage] = useState<Page>(first);
  const [bot, setBot] = useState<Bot>(active);
  const [open, setOpen] = useState(false);
  const [schedule, setSchedule] = useState<ChatBot>();
  const change = (show: boolean) => {
    if (show) {
      setBot(active);
      setPage(first);
    }
    setOpen(show);
  };
  const trigger = useRef<HTMLButtonElement>(null);
  // Only the compact picker fits next to its trigger. Keep every detail step
  // in one dialog so saving a profile never repositions it against the viewport.
  const picker = page === "Bots";
  const body = (
    <BotPanel
      key={page}
      {...{ bot, page, mode, folderId }}
      go={setPage}
      choose={(next) => {
        setBot(next);
        setPage(mode === "desktop" ? "Bot details" : "Activity");
      }}
      close={() => change(false)}
      schedule={() => {
        change(false);
        setSchedule(bot.id);
      }}
    />
  );
  return (
    <>
      {mode === "desktop" ? (
        <Popover open={open && picker} onOpenChange={change}>
          <PopoverTrigger
            ref={trigger}
            className={styles.trigger}
            aria-label={thread ? `Choose a bot, currently ${active.name}` : "Browse bots"}
          >
            {thread ? (
              <>
                <Avatar bot={active} size={27} />
                {active.name}
              </>
            ) : (
              <>
                <Shapes size={16} /> Bots
              </>
            )}
            <ChevronDown size={13} />
          </PopoverTrigger>
          {picker && (
            <PopoverContent
              align={thread ? "end" : "start"}
              sideOffset={10}
              aria-label={page}
              className={styles.picker}
            >
              {body}
            </PopoverContent>
          )}
        </Popover>
      ) : (
        <Dialog open={open} onOpenChange={change}>
          <DialogTrigger
            className={
              mode === "drawer"
                ? styles.circle
                : mode === "home"
                  ? styles.home
                  : styles.phoneTrigger
            }
            aria-label={
              mode === "drawer"
                ? "Open navigation"
                : mode === "home"
                  ? "Choose a bot"
                  : `${active.name} activity`
            }
          >
            {mode === "drawer" ? (
              <Menu size={20} />
            ) : mode === "home" ? (
              <>
                <Avatar bot={active} size={32} /> Bots <ChevronDown size={15} />
              </>
            ) : (
              <>
                <Avatar
                  interactive={!open && !thread?.specialists?.length}
                  bot={active}
                  size={46}
                />
                <span>{active.name}</span>
              </>
            )}
          </DialogTrigger>
          <DialogContent
            aria-describedby={undefined}
            showCloseButton={false}
            className={`${styles.phone} ${page === "Navigation" ? styles.glass : ""}`}
          >
            <DialogTitle className="sr-only">{page}</DialogTitle>
            {body}
          </DialogContent>
        </Dialog>
      )}
      {mode === "desktop" && !picker && (
        <Dialog open={open} onOpenChange={change}>
          <DialogContent
            aria-describedby={undefined}
            showCloseButton={false}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              trigger.current?.focus({ preventScroll: true });
            }}
            className={`${styles.panel} flex max-h-[90dvh] flex-col overflow-hidden bg-background p-5 sm:max-w-[464px]`}
          >
            <DialogTitle className="sr-only">{page}</DialogTitle>
            {body}
          </DialogContent>
        </Dialog>
      )}
      {schedule && <NewRoutine botId={schedule} close={() => setSchedule(undefined)} />}
    </>
  );
}

function NewRoutine({ botId, close }: { botId: ChatBot; close: () => void }) {
  const tasks = useCloudTasks();
  return (
    <RoutineDialog
      open
      botId={botId}
      onOpenChange={(show) => {
        if (!show) close();
      }}
      onSaved={() => void tasks.refetch()}
    />
  );
}

function BotPanel({
  bot,
  page,
  mode,
  folderId,
  go,
  choose,
  close,
  schedule,
}: Pick<Props, "mode" | "folderId"> & {
  bot: Bot;
  page: Page;
  go: (page: Page) => void;
  choose: (next: Bot) => void;
  close: () => void;
  schedule: () => void;
}) {
  const api = useApi();
  const bots = profiles(useSettings().data?.settings);
  const [draft] = useState(() => (page === "New bot" ? blankBot() : bot));
  const router = useRouter();
  const data = useActivityData("tasks");
  const { routines, sessions, active, history, runDetail } = botActivity(
    bot,
    data.threads.data,
    data.tasks.data,
    data.runs.data,
    bots,
  );
  const [starting, setStarting] = useState(false);
  const [filter, setFilter] = useState<"All" | "Chats" | "Runs">("All");
  const [search, setSearch] = useState<string>();
  const mobile = mode !== "desktop";
  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      const next = await call(api, (client) =>
        client["ruth.createThread"]({ botId: bot.id, ...(folderId ? { folderId } : {}) }),
      );
      invalidate(api, ["threads"]);
      close();
      router.push(`/chat/${next.id}`);
    } catch (error) {
      toast.error(errorMessage(error));
      setStarting(false);
    }
  };
  const newChat = (
    <button className={styles.newChat} disabled={starting} onClick={() => void start()}>
      <SquarePen size={17} />
      {starting ? "Starting…" : page === "Navigation" ? "New" : `Chat with ${bot.name}`}
    </button>
  );
  const dismiss = (
    <button className={styles.circle} onClick={close} aria-label="Close">
      <X size={19} />
    </button>
  );
  const loading = [data.threads, data.tasks, data.runs].some((q) => q.loading && !q.data);
  const failed = [data.threads, data.tasks, data.runs].filter((q) => q.error);
  const warning = failed.length > 0 && (
    <button className={styles.row} onClick={() => failed.forEach((q) => void q.refetch())}>
      Some activity couldn’t load. Retry
    </button>
  );
  if (page === "Edit bot" || page === "New bot")
    return (
      <div className={styles.scroll}>
        <BotEditor
          initial={draft}
          onSave={choose}
          onCancel={() =>
            page === "Edit bot"
              ? go("Bot details")
              : mode === "drawer"
                ? go("Navigation")
                : go("Bots")
          }
        />
      </div>
    );
  const add = (
    <button className={styles.back} onClick={() => go("New bot")}>
      <Plus size={18} />
      New bot
    </button>
  );
  if (page === "Navigation") {
    const chats = (data.threads.data ?? []).filter(
      (t) => t.kind === "chat" && t.title.toLowerCase().includes(search?.toLowerCase() ?? ""),
    );
    return (
      <>
        <div className={styles.bar}>{dismiss}</div>
        <div className={styles.scroll}>
          {search === undefined ? (
            <nav className={styles.nav}>
              <Link href="/" onClick={close}>
                <House />
                Home
              </Link>
              <Link href="/?tab=notebooks" onClick={close}>
                <Notebook />
                Notebooks
              </Link>
              <Link href="/?tab=notes" onClick={close}>
                <StickyNote />
                Notes
              </Link>
              <Link href="/?tab=sources" onClick={close}>
                <Files />
                Sources
              </Link>
            </nav>
          ) : null}
          {search === undefined ? (
            <>
              <div className={styles.bar}>
                <h3>Bots</h3>
                {add}
              </div>
              <nav className={styles.botLinks}>
                {bots.map((item) => (
                  <button key={item.id} onClick={() => choose(item)}>
                    <Avatar
                      working={!!botActivity(item, [], [], data.runs.data).active}
                      bot={item}
                      size={28}
                    />
                    {item.name}
                  </button>
                ))}
              </nav>
            </>
          ) : (
            <input
              autoFocus
              className={styles.search}
              aria-label="Search chat titles"
              placeholder="Search chat titles"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <h3>Recent conversations</h3>
          {warning}
          {chats.map((t) => (
            <Link onClick={close} className={styles.chat} key={t.id} href={`/chat/${t.id}`}>
              {t.title}
            </Link>
          ))}
          {!chats.length && <p>{data.threads.data ? "No chats found" : "Loading chats…"}</p>}
        </div>
        <div className={styles.bar}>
          {newChat}
          <div className="flex gap-2">
            <button
              aria-label={search === undefined ? "Find a chat" : "End search"}
              className={styles.circle}
              onClick={() => setSearch(search === undefined ? "" : undefined)}
            >
              {search === undefined ? <Search size={20} /> : <X size={20} />}
            </button>
            <Link aria-label="Settings" className={styles.circle} onClick={close} href="/settings">
              <Settings size={20} />
            </Link>
          </div>
        </div>
      </>
    );
  }
  if (page === "Bots")
    return (
      <>
        <div className={styles.bar}>
          <h3>Bots</h3>
          {mobile && dismiss}
        </div>
        {mobile ? (
          <div className={styles.scroll}>
            {bots.map((item) => (
              <button key={item.id} className={styles.row} onClick={() => choose(item)}>
                <Avatar bot={item} size={60} />
                <span className="flex-1">
                  <strong>{item.name}</strong>
                  <small>{item.role}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            <button className={styles.row} onClick={() => go("New bot")}>
              <span className="grid w-[60px] place-items-center">
                <Plus size={22} />
              </span>
              <strong className="flex-1">New bot</strong>
            </button>
          </div>
        ) : (
          <>
            <div className={styles.grid}>
              {bots.map((item) => {
                const live = botActivity(item, [], [], data.runs.data).active;
                return (
                  <button className={styles.choice} key={item.id} onClick={() => choose(item)}>
                    <span className="relative">
                      <Avatar working={!!live} size={58} bot={item} />
                      <i
                        aria-label={live ? "Active run" : "No active run"}
                        className={live ? "bg-green-400" : "bg-neutral-500"}
                      />
                    </span>
                    {item.name}
                  </button>
                );
              })}
            </div>
            {add}
          </>
        )}
      </>
    );
  const row = (title: string, description: string, end: ReactNode = <ChevronRight size={16} />) => (
    <>
      <span>
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      {end}
    </>
  );
  const section = (title: Page, description: string) => (
    <button className={styles.row} onClick={() => go(title)}>
      {row(title, description)}
    </button>
  );
  const activity = page === "Activity";
  const back = page === "Bot details" ? (mobile ? "Activity" : "Bots") : "Bot details";
  const visible = history.filter(
    (item) => filter === "All" || (filter === "Chats" ? item.kind === "chat" : item.kind === "run"),
  );
  return (
    <>
      <div className={styles.bar}>
        {mobile && activity ? (
          mode === "drawer" || mode === "home" ? (
            <button
              aria-label="Navigation"
              className={styles.circle}
              onClick={() => go(mode === "home" ? "Bots" : "Navigation")}
            >
              <ArrowLeft size={20} />
            </button>
          ) : (
            dismiss
          )
        ) : (
          <button className={styles.back} onClick={() => go(back)}>
            <ArrowLeft size={16} />
            {back}
          </button>
        )}
        {mobile && activity ? (
          <div className="flex gap-2">
            <button
              aria-label="Filter activity"
              className={styles.circle}
              onClick={() =>
                setFilter(filter === "All" ? "Chats" : filter === "Chats" ? "Runs" : "All")
              }
            >
              <ListFilter size={20} />
            </button>
            <button
              aria-label="Bot details"
              className={styles.circle}
              onClick={() => go("Bot details")}
            >
              <Ellipsis size={20} />
            </button>
          </div>
        ) : (
          dismiss
        )}
      </div>
      <div className={styles.scroll}>
        <div className={styles.identity}>
          <Avatar working={!!active} bot={bot} size={mobile ? 74 : 48} />
          <div>
            <h2>{bot.name}</h2>
            {(!activity || !mobile) && <p>{bot.role}</p>}
          </div>
        </div>
        {warning}
        {loading && page !== "Bot details" && <p role="status">Loading activity…</p>}
        {page === "Bot details" && (
          <>
            {!mobile && section("Activity", "Chats and recent runs")}
            {section("Routines", "Manage scheduled work")}
            {section("Computer", "View Cloud activity and access")}
            {section("Edit bot", "Avatar, instructions and delegation")}
          </>
        )}
        {page === "Routines" && (
          <>
            <div className={styles.bar}>
              <h3>Routines</h3>
              <button className={styles.back} onClick={schedule}>
                <Plus size={16} />
                New routine
              </button>
            </div>
            {routines.map((t) => (
              <Link onClick={close} key={t.id} className={styles.row} href={`/tasks/${t.id}`}>
                {row(
                  t.title,
                  describeSchedule(t.schedule),
                  <small>{t.enabled ? "On" : "Paused"}</small>,
                )}
              </Link>
            ))}
            {data.tasks.data && !routines.length && <p>No routines yet.</p>}
          </>
        )}
        {page === "Computer" && (
          <>
            <h3>Cloud computer</h3>
            {data.runs.data && (
              <div className={styles.row}>
                {row(
                  active ? active.taskTitle : "No active session",
                  active
                    ? runDetail(active, active.status)
                    : "A scheduled run starts the computer.",
                  <Monitor size={20} />,
                )}
              </div>
            )}
            {active?.status === "running" && <DesktopView key={active.id} runId={active.id} />}
            <h3>Network access by routine</h3>
            {routines.map((t) => (
              <Link onClick={close} key={t.id} className={styles.row} href={`/tasks/${t.id}`}>
                {row(t.title, t.network === "open" ? "Open network" : "Package registries only")}
              </Link>
            ))}
            {data.tasks.data && !routines.length && (
              <p>New routines default to package registries only.</p>
            )}
          </>
        )}
        {(page === "Routines" || page === "Computer") && (
          <>
            <h3>Recent runs</h3>
            {sessions.slice(0, 6).map((run) => (
              <Link onClick={close} key={run.id} className={styles.row} href={runHref(run)}>
                {row(
                  run.taskTitle,
                  runDetail(
                    run,
                    `${new Date(run.scheduledFor).toLocaleDateString()} · ${run.status}`,
                  ),
                )}
              </Link>
            ))}
            {data.runs.data && !sessions.length && <p>No runs yet.</p>}
          </>
        )}
        {activity && (
          <>
            {filter !== "All" && (
              <button onClick={() => setFilter("All")} className={styles.back}>
                {filter} <X size={14} />
              </button>
            )}
            {visible.map((item) => (
              <Link
                onClick={close}
                className={`${styles.row} ${styles.activity}`}
                key={item.kind === "chat" ? item.thread.id : item.run.id}
                href={item.kind === "chat" ? `/chat/${item.thread.id}` : runHref(item.run)}
              >
                {row(
                  item.title,
                  item.detail,
                  <i>
                    {item.kind === "chat" ? <MessageCircle size={18} /> : <Monitor size={18} />}
                  </i>,
                )}
              </Link>
            ))}
            {!visible.length && data.threads.data && data.runs.data && <p>No activity yet.</p>}
          </>
        )}
      </div>
      {(activity || page === "Bot details") && newChat}
    </>
  );
}
