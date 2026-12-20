import type { FileId } from "@avenire/contracts";
import type { RenderNode } from "@avenire/client-runtime/answer-ui";
import { call } from "@avenire/client-runtime/rpc";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { useApi } from "../../../lib/rpc";
import { citationHref, citationLabel, type Citation } from "../logic/citations";
import { str } from "./AnswerControl";

const PdfPage = dynamic(() => import("./AnswerPdfPage"), { ssr: false });

const markdown = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype)
  .use(rehypeKatex);

export function AnswerMarkdown({ text, math }: { text: string; math: boolean }) {
  const content = useMemo(() => {
    const source = math ? "$$\n" + text + "\n$$" : text;
    const tree = markdown.runSync(markdown.parse(source));
    return toJsxRuntime(tree, {
      Fragment,
      jsx,
      jsxs,
      components: {
        img: ({ alt }) => <span>{alt}</span>,
        a: ({ children }) => <span>{children}</span>,
        input: () => null,
      },
    });
  }, [text, math]);
  return <div className="ruth-md">{content}</div>;
}

export function resolvedCitation(p: RenderNode["props"]): Citation | null {
  const fileId = str(p.resolvedFileId);
  if (p.sourceStatus !== "resolved" || !fileId) return null;
  const page = Number(str(p.resolvedPage));
  const start = str(p.resolvedStartSec);
  const startSec = start.trim() ? Number(start) : NaN;
  return {
    chunkId: str(p.chunkId),
    fileId,
    title: str(p.resolvedTitle) || "Source",
    page: Number.isSafeInteger(page) && page > 0 ? page : null,
    startSec: Number.isFinite(startSec) && startSec >= 0 ? startSec : null,
    slide: null,
  };
}

export function AnswerMedia({ node }: { node: RenderNode }) {
  const citation = resolvedCitation(node.props);
  const audio = node.type === "Audio";
  const label =
    str(node.props.label) || (citation ? citationLabel(citation) : audio ? "Audio" : "Image");
  if (!citation)
    return (
      <span role="status">
        {label} · {node.props.sourceStatus === "loading" ? "Loading…" : "Unavailable"}
      </span>
    );
  return (
    <ResolvedMedia
      key={JSON.stringify([citation.fileId, citation.page, citation.startSec, audio])}
      citation={citation}
      audio={audio}
      label={label}
      kind={str(node.props.resolvedKind)}
    />
  );
}

function ResolvedMedia({
  citation,
  audio,
  label,
  kind,
}: {
  citation: Citation;
  audio: boolean;
  label: string;
  kind: string;
}) {
  const api = useApi();
  const [content, setContent] = useState<{ url: string; mimeType: string | null } | null>();
  const [failed, setFailed] = useState(false);
  const { fileId, page, startSec } = citation;
  useEffect(() => {
    let active = true;
    void call(api, (client) => client["library.getFileContentUrl"]({ fileId: fileId as FileId }))
      .then((result) => {
        if (active) setContent(result);
      })
      .catch(() => {
        if (active) setContent(null);
      });
    return () => {
      active = false;
    };
  }, [api, fileId]);
  const href = citationHref(citation);
  const mimeType =
    content?.mimeType ??
    ({ pdf: "application/pdf", image: "image/*", audio: "audio/*" }[kind] || "");
  const supported = audio
    ? mimeType.startsWith("audio/")
    : mimeType.startsWith("image/") || mimeType === "application/pdf";
  if (failed || (content && !supported) || content === null)
    return (
      <a className="ruth-cite" href={href}>
        {label} · Open source
      </a>
    );
  if (!content) return <span role="status">{label} · Loading…</span>;
  if (audio)
    return (
      <div className="ar-media">
        <audio
          controls
          preload="none"
          src={content.url}
          aria-label={label}
          onError={() => setFailed(true)}
          onLoadedMetadata={(event) => {
            if (startSec !== null)
              event.currentTarget.currentTime = Math.min(
                startSec,
                event.currentTarget.duration || startSec,
              );
          }}
        />
        <a className="ruth-cite" href={href}>
          {label}
        </a>
      </div>
    );
  return (
    <a className="ar-media" href={href} aria-label={`Open ${label}`}>
      {mimeType === "application/pdf" ? (
        <PdfPage
          url={content.url}
          page={page ?? 1}
          label={label}
          onFailure={() => setFailed(true)}
        />
      ) : (
        <img src={content.url} alt={label} loading="lazy" onError={() => setFailed(true)} />
      )}
      <span className="ruth-cite">{label}</span>
    </a>
  );
}
