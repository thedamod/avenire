// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { activityList, recentToastRun } from "@avenire/client-logic/activity";
import { useActivity } from "./activity";

const query = vi.hoisted(() => vi.fn());
vi.mock("~/lib/rpc", () => ({ useQuery: query }));

it("combines chats and runs, refreshes visible work once, and stops when it finishes", async () => {
  const refetch = vi.fn();
  const now = new Date(2026, 5, 15, 8);
  const run = {
    id: "run",
    taskId: "routine",
    taskTitle: "Review physics",
    status: "running",
    startedAt: now.toISOString(),
    folderId: "actual",
    assets: [{}],
    finishedAt: null as string | null,
  };
  const data = new Map<string, unknown>([
    [
      "library-threads",
      [
        { kind: "ruth-cloud", id: "cloud" },
        {
          kind: "chat",
          id: "chat",
          title: "Light",
          updatedAt: new Date(2026, 5, 14, 23).toISOString(),
        },
      ],
    ],
    ["tasks-cloud-runs", [run]],
    [
      "activity-cloud-tasks",
      [
        {
          id: "routine",
          title: "Physics",
          preHydration: [{ selector: { explicit: { folderIds: ["default"] } } }],
        },
      ],
    ],
  ]);
  query.mockImplementation((_, key) => ({ data: data.get(key), refetch }));
  function Feed({ search = "" }) {
    const { items, tasks, runs } = useActivity("tasks");
    const { groups, counts } = activityList(items!, tasks.data!, [], "all", search, now);
    return (
      <>
        {counts.all} entries
        {groups.map(([label, entries]) => (
          <section key={label}>
            {label}
            {entries.map((item) => (
              <a key={item.id} href={item.href} data-folder={item.folderId}>
                {item.title}
              </a>
            ))}
          </section>
        ))}
        {recentToastRun(runs.data, now.getTime())?.id && "Report ready"}
      </>
    );
  }
  const host = document.createElement("div");
  const root = createRoot(host);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  try {
    await act(() => root.render(<Feed />));
    expect(host.textContent).toBe("3 entriesTodayOvernight: review physicsThis weekLight");
    expect(host.querySelector("a")?.dataset.folder).toBe("actual");
    vi.advanceTimersByTime(8000);
    expect(refetch).toHaveBeenCalledOnce();
    visibility.mockReturnValue("hidden");
    vi.advanceTimersByTime(8000);
    expect(refetch).toHaveBeenCalledOnce();
    visibility.mockReturnValue("visible");
    data.set("tasks-cloud-runs", [{ ...run, status: "succeeded", finishedAt: now.toISOString() }]);
    await act(() => root.render(<Feed search=" PHYSICS " />));
    expect(host.textContent).toBe("3 entriesTodayOvernight: review physicsReport ready");
    expect(host.querySelector("a")?.getAttribute("href")).toBe("/report/run");
    vi.advanceTimersByTime(16000);
    expect(refetch).toHaveBeenCalledOnce();
  } finally {
    await act(() => root.unmount());
    visibility.mockRestore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
