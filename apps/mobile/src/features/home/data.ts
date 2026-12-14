import { WORKING } from "@avenire/client-logic/ingestion";
import { buildActivity, type ActivityItem } from "@avenire/client-logic/activity";
import { useMemo, useRef, useState } from "react";
import type {
  FileId,
  Folder,
  FolderColor,
  FolderCover,
  IngestionJob,
  LibraryFile,
} from "@avenire/contracts";
import {
  call,
  invalidateLibrary,
  updateLatestJob,
} from "@avenire/client-runtime/rpc";
import { useQuery, useStream } from "../../lib/useRpc";
import { useApi } from "../../state/api";
import type { CoverDrawing } from "../../ui";

export const coverColors: Record<FolderColor, string> = {
  blue: "#2B9BD8",
  pink: "#EF4579",
  green: "#18803A",
  yellow: "#D9A50D",
  purple: "#B48BF2",
  orange: "#E8842C",
  teal: "#2BB5A5",
  gray: "#A3A3A3",
};
export const coverDrawings: Record<FolderCover, CoverDrawing> = {
  cradle: "thermo",
  globe: "ethics",
  compass: "options",
  flask: "ochem",
  book: "research",
  atom: "stat",
  chart: "options",
  leaf: "research",
  none: "research",
};

export function useHomeLibrary() {
  const folders = useQuery(
    (client) => client["library.listFolders"](),
    "library-folders",
  );
  const files = useQuery(
    (client) => client["library.listFiles"]({}),
    "library-files",
  );
  const activeFolders = useMemo(
    () =>
      folders.data
        ?.filter((folder) => folder.archivedAt === null)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [folders.data],
  );
  const activeFiles = useMemo(
    () =>
      files.data
        ?.filter((file) => file.placement !== "archived")
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [files.data],
  );
  const folderById = useMemo(
    () => new Map(activeFolders?.map((folder) => [folder.id, folder])),
    [activeFolders],
  );
  const notes = useMemo(
    () =>
      activeFiles
        ?.filter((file) => file.kind === "note")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [activeFiles],
  );
  const sources = useMemo(
    () => activeFiles?.filter((file) => file.kind !== "note"),
    [activeFiles],
  );
  return {
    folders: activeFolders,
    files: activeFiles,
    notes,
    sources,
    folderById,
    error: folders.error ?? files.error,
    loaded: activeFolders !== undefined && activeFiles !== undefined,
    refetch: () => {
      void folders.refetch();
      void files.refetch();
    },
  };
}

export type HomeActivity = ActivityItem & { folder: Folder | undefined };

export function useHomeActivity(folders: readonly Folder[] | undefined) {
  const threads = useQuery(
    (client) => client["ruth.listThreads"](),
    "library-threads",
  );
  const runs = useQuery(
    (client) => client["cloud.listRuns"]({ limit: 50 }),
    "home-cloud-runs",
  );
  const tasks = useQuery(
    (client) => client["cloud.listTasks"](),
    "activity-cloud-tasks",
  );
  const items = useMemo<HomeActivity[] | undefined>(() => {
    if (threads.data === undefined && runs.data === undefined) return undefined;
    const folderById = new Map(folders?.map((folder) => [folder.id, folder]));
    return buildActivity(threads.data ?? [], runs.data ?? [], tasks.data ?? [], {
      preserveCase: true,
    }).map((item) => ({
      ...item,
      folder: item.folderId ? folderById.get(item.folderId) : undefined,
    }));
  }, [threads.data, runs.data, tasks.data, folders]);
  return {
    items,
    runs: runs.data,
    cloudThread: threads.data?.find((thread) => thread.kind === "ruth-cloud"),
    error: threads.error ?? runs.error ?? tasks.error,
    refetch: () => {
      void threads.refetch();
      void runs.refetch();
      void tasks.refetch();
    },
  };
}

export function useSourceJobs(files: readonly LibraryFile[] | undefined) {
  const api = useApi();
  const [jobs, setJobs] = useState<ReadonlyMap<FileId, IngestionJob>>(
    () => new Map(),
  );
  const [error, setError] = useState<unknown>();
  const [attempt, setAttempt] = useState(0);
  const visible = useRef(files);
  visible.current = files;
  const requested = useRef(new Set<string>());
  useStream(
    (client) => client["library.watchIngestion"](),
    (job) => {
      setError(undefined);
      if (
        visible.current &&
        !visible.current.some((file) => file.id === job.fileId) &&
        !requested.current.has(job.fileId)
      ) {
        requested.current.add(job.fileId);
        invalidateLibrary(api, ["files", "folders"]);
      }
      setJobs((before) => updateLatestJob(before, job));
      // Indexing can change filing and counts; duplicate terminal events need no refresh.
      if (!WORKING.has(job.status) && !requested.current.has(job.id)) {
        requested.current.add(job.id);
        invalidateLibrary(api, ["files", "folders"]);
      }
    },
    `home-ingestion-${attempt}`,
    setError,
  );
  return {
    jobs,
    error,
    reconnect: () => setAttempt((value) => value + 1),
    retry: async (fileId: FileId) => {
      const job = await call(api, (client) =>
        client["library.setIngestionPaused"]({ fileId, paused: false }),
      );
      setJobs((before) => updateLatestJob(before, job));
    },
  };
}

export function relativeTime(iso: string, now = Date.now()): string {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  const hours = Math.floor((now - Date.parse(iso)) / 3_600_000);
  if (days >= 2) return `${days}d ago`;
  if (days === 1) return "Yesterday";
  return hours >= 1 ? `${hours}h ago` : "Just now";
}
export function timestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours ? `${hours}:${String(minutes).padStart(2, "0")}` : minutes}:${String(total % 60).padStart(2, "0")}`;
}
