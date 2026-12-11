import { ava } from "../content.ts";

/** Completed-answer layout from web/features/ephemeral/EphemeralPrompt, without RPC. */
export function EphemeralPreview() {
  return (
    <div
      className="ava-demo ephemeral-preview"
      aria-label="Ava desktop prompt with a completed answer"
    >
      <div className="ephemeral-preview-content flex w-full flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <kbd className="prompt-shortcut">⌥ Space</kbd>
          <span className="prompt-preview-question">{ava.cited.question}</span>
        </div>
        <div className="flex flex-col gap-2.5">
          <p className="ephemeral-answer">
            Water can cross a membrane on its own, but slowly. <strong>Aquaporins</strong> give it a
            fast, selective path through the membrane.
          </p>
          <p className="text-xs leading-4 text-muted-foreground">
            Cell transport · p. 8 · Membrane lab notes
          </p>
          <div
            className="ephemeral-actions flex items-center gap-4 pt-0.5"
            aria-label="Example chat actions"
          >
            <span className="font-medium text-ruth-text">Save to notebook</span>
            <span className="text-foreground-soft">Copy</span>
            <span className="text-foreground-soft">Open in chat</span>
            <span className="ml-auto font-mono text-muted-foreground">esc</span>
          </div>
        </div>
      </div>
    </div>
  );
}
