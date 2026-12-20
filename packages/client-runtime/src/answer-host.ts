import type { AnswerSessions } from "./answer-ui.ts";

/** An answer may suggest a draft. Only the ordinary user submit path can send it. */
export function answerDraft(action: string, value: string): string | null {
  const text = value.trim();
  if (!text || text.length > 2048) return null;
  switch (action) {
    case "ask":
      return text;
    case "compare":
      return "Compare the following using my sources.\n\n" + text;
    case "save":
      return "Save this as a new note in my notebook.\n\n" + text;
    case "insert":
      return (
        "Help me insert this into a note. Ask me which note to use before making changes.\n\n" +
        text
      );
    default:
      return null;
  }
}

/** Hex keeps IDs distinct even with punctuation and fits SecureStore's key alphabet. */
export function answerProgressKey(owner: string, thread: string) {
  const encode = (s: string) => Array.from(s, (c) => c.codePointAt(0)!.toString(16)).join("-");
  return "avenire.answer.v1." + encode(owner) + "." + encode(thread);
}

interface LocalStore {
  read(key: string): Promise<string | null> | string | null;
  write(key: string, value: string): Promise<void> | void;
}

const writes = new Map<string, Promise<void>>();

const active = new Map<string, Set<() => void>>();

/** Thread deletion can also originate in a library menu without a mounted chat. */
export async function forgetAnswerProgress(
  key: string,
  remove: (key: string) => void | Promise<void>,
) {
  for (const cancel of active.get(key) ?? []) cancel();
  const pending = writes.get(key);
  if (pending) await pending;
  await remove(key);
}

/** Coalesce fast controls. A late load never replaces a newer gesture. */
export function connectAnswerProgress(
  sessions: AnswerSessions,
  key: string,
  storage: LocalStore,
  onError: (cause: unknown) => void,
) {
  let disposed = false;
  let dirty = false;
  let edited = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!dirty) return;
    dirty = false;
    const snapshot = sessions.dump();
    const previous = writes.get(key);
    const pending = (async () => {
      if (previous) await previous;
      await storage.write(key, snapshot);
    })().catch(onError);
    writes.set(key, pending);
    void pending.then(() => {
      if (writes.get(key) === pending) writes.delete(key);
    });
  };
  const stop = sessions.onEdit(() => {
    edited = true;
    dirty = true;
    timer ??= setTimeout(flush, 250);
  });
  const load = async () => {
    const previous = writes.get(key);
    if (previous) await previous;
    const saved = await storage.read(key);
    if (saved && !disposed) sessions.restore(saved, edited);
  };
  const connections = active.get(key) ?? new Set<() => void>();
  const cancel = () => {
    disposed = true;
    stop();
    clearTimeout(timer);
    dirty = false;
    connections.delete(cancel);
    if (!connections.size && active.get(key) === connections) active.delete(key);
  };
  connections.add(cancel);
  active.set(key, connections);
  void load().catch(onError);
  return {
    flush,
    dispose() {
      flush();
      cancel();
    },
  };
}
