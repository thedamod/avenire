import { Chip } from "@avenire/ui/components/chip";
import { Kbd } from "@avenire/ui/components/kbd";
import { FileKindIcon } from "../../../web/src/components/app/FileKindIcon.tsx";
import { NotebookTag } from "../../../web/src/components/app/NotebookSwatch.tsx";
import wikipedia from "../assets/source-wikipedia.png";
import { files } from "../content.ts";

/** Read-only preview of the desktop HomeComposer. */
export function LibraryComposerPreview() {
  return (
    <div className="library-preview-composer">
      <p className="text-muted-foreground">Search your files, web, ask AI anything</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground-soft">
        <span>＋ Add context</span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
            <path
              d="M2 4h4l1.5 1.5H14v7H2z"
              fill="none"
              stroke="currentColor"
              strokeLinejoin="round"
            />
          </svg>
          All notebooks
        </span>
        <span className="ml-auto hidden items-center gap-2 text-muted-foreground sm:flex">
          Search <Kbd className="h-5 border-b border-input bg-surface-4">Ctrl Enter</Kbd>
        </span>
        <Chip variant="ruth" className="ml-auto sm:ml-0">
          Ask Ava{" "}
          <Kbd className="h-5 border-b border-ruth-line bg-ruth/15 text-ruth-text">Enter</Kbd>
        </Chip>
      </div>
    </div>
  );
}

const tabs = [
  { label: "Notebooks", count: 3 },
  { label: "Notes", count: 6 },
  { label: "Sources", count: 17 },
];

const filters = [
  { kind: "pdf", label: "PDFs and documents" },
  { kind: "video", label: "Video and audio" },
  { kind: "web-page", label: "Web pages" },
  { kind: "image", label: "Images" },
] as const;

/** HomePage → SourcesTab → FileRow, with a small set of sample sources. */
export function LibraryPreview() {
  return (
    <div className="library-preview" aria-label="Avenire Sources tab">
      <LibraryComposerPreview />
      <div className="library-preview-tabs flex gap-6 border-b border-border text-foreground-soft">
        {tabs.map(({ label, count }) => (
          <span key={label} data-current={label === "Sources" || undefined}>
            {label} <small>{count}</small>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Chip active>All</Chip>
        <Chip>
          Unfiled <span className="text-muted-foreground">2</span>
        </Chip>
        {filters.map(({ kind, label }) => (
          <Chip key={kind} aria-label={label}>
            <FileKindIcon kind={kind} size={14} />
          </Chip>
        ))}
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-transparent">
        {files.rows.map((row) => (
          <li key={row.name} className="library-preview-row">
            <span className="flex size-6 items-center justify-center">
              {row.kind === "web-page" ? (
                <img src={wikipedia.src} alt="" className="size-4 rounded-sm bg-foreground" />
              ) : (
                <FileKindIcon kind={row.kind} />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium" title={row.name}>
                {row.name}
              </p>
              <p className="truncate text-muted-foreground">{row.meta}</p>
            </div>
            <div className="library-preview-notebook">
              {"notebook" in row ? (
                <NotebookTag {...row.notebook} />
              ) : (
                <span className="truncate text-foreground-soft">＋ {row.suggestion}</span>
              )}
            </div>
            <span className="text-right text-xs text-muted-foreground">{row.time}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
