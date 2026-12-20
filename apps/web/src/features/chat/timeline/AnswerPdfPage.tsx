"use client";
import { pdfWorkerUrl } from "../../../lib/pdfWorker";
import type { PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist";
import { useEffect, useRef } from "react";
export default function PdfPage({
  url,
  page,
  label,
  onFailure,
}: {
  url: string;
  page: number;
  label: string;
  onFailure: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const failure = useRef(onFailure);
  useEffect(() => {
    failure.current = onFailure;
  }, [onFailure]);
  useEffect(() => {
    let active = true;
    let task: PDFDocumentLoadingTask | undefined;
    let rendering: RenderTask | undefined;
    void (async () => {
      const pdfjs = await import("pdfjs-dist");
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      task = pdfjs.getDocument({ url });
      const pdf = await task.promise;
      if (!active) return;
      const image = await pdf.getPage(page);
      const canvas = canvasRef.current;
      if (!active || !canvas) return;
      const original = image.getViewport({ scale: 1 });
      const viewport = image.getViewport({
        scale: 1200 / Math.max(original.width, original.height),
      });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      rendering = image.render({ canvas, viewport });
      await rendering.promise;
    })().catch(() => {
      if (active) failure.current();
    });
    return () => {
      active = false;
      rendering?.cancel();
      void task?.destroy();
    };
  }, [url, page]);
  return <canvas ref={canvasRef} role="img" aria-label={label} />;
}
