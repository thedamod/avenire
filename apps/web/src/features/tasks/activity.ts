"use client";

import { useMemo } from "react";
import { useQuery } from "~/lib/rpc";
import { buildActivity, useLiveRuns } from "@avenire/client-logic/activity";
export { runHref, runTime, taskFolderIds, type ActivityItem } from "@avenire/client-logic/activity";

const visible = () => document.visibilityState === "visible";

/** Threads, runs and tasks in parallel. Run lists have no live projection; call `refetch`. */
export function useActivityData(prefix: string) {
  const threads = useQuery((client) => client["ruth.listThreads"](), "library-threads");
  const runs = useQuery(
    (client) => client["cloud.listRuns"]({ limit: 50 }),
    `${prefix}-cloud-runs`,
  );
  const tasks = useCloudTasks();
  useLiveRuns(runs.data, runs.refetch, true, visible);
  return { threads, runs, tasks };
}

export function useActivity(prefix: string, separator?: string) {
  const data = useActivityData(prefix);
  const items = useMemo(
    () =>
      (data.threads.data || data.threads.error) && (data.runs.data || data.runs.error)
        ? buildActivity(
            data.threads.data ?? [],
            data.runs.data ?? [],
            data.tasks.data ?? [],
            separator ? { separator } : {},
          )
        : undefined,
    [
      data.threads.data,
      data.threads.error,
      data.runs.data,
      data.runs.error,
      data.tasks.data,
      separator,
    ],
  );
  return {
    ...data,
    items,
    // Show what loaded even if one source failed; error only when nothing came back.
    error:
      !data.threads.data && !data.runs.data ? (data.threads.error ?? data.runs.error) : undefined,
    refetch: () => {
      void data.threads.refetch();
      void data.runs.refetch();
      void data.tasks.refetch();
    },
  };
}

/** Shared task cache keeps Home, scheduled rows and detail controls in sync. */
export function useCloudTasks() {
  return useQuery((client) => client["cloud.listTasks"](), "activity-cloud-tasks");
}
