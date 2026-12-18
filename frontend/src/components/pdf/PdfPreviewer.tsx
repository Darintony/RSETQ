import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, FileWarning, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '../../services/api';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfPreviewerProps {
  file?: File | null;
  documentId?: string | null;
  guestSessionToken?: string;
}

export const PdfPreviewer: React.FC<PdfPreviewerProps> = ({ file, documentId, guestSessionToken }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!file && !documentId) {
        setPdfDoc(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        let buffer: ArrayBuffer;
        if (file) {
          buffer = await file.arrayBuffer();
        } else {
          const blob = await api.fetchProtectedPdfBlob(documentId!, guestSessionToken);
          buffer = await blob.arrayBuffer();
        }
        const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const doc = await task.promise;
        if (!cancelled) {
          setPdfDoc(doc);
          setNumPages(doc.numPages);
          setPageNum(1);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Unable to preview PDF document.');
          setPdfDoc(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [file, documentId, guestSessionToken]);

  useEffect(() => {
    let cancelled = false;
    async function renderPage() {
      if (!pdfDoc || !canvasRef.current) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx || cancelled) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      } catch {
        // Ignore cancelled render
      }
    }
    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale]);

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700 flex flex-col items-center gap-2">
        <FileWarning className="w-6 h-6" />
        <p className="font-medium">{error}</p>
      </div>
    );
  }

  if (loading) {
    return <div className="h-72 rounded-2xl bg-slate-100 animate-pulse flex items-center justify-center text-sm text-slate-500">Rendering PDF preview...</div>;
  }

  if (!pdfDoc) return null;

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-100 overflow-hidden">
      <div className="bg-white border-b border-slate-200 px-3 py-2 flex items-center justify-between gap-2 text-xs font-medium text-slate-700">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={pageNum <= 1}
            onClick={() => setPageNum((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="px-2">
            Page {pageNum} of {numPages}
          </span>
          <button
            type="button"
            disabled={pageNum >= numPages}
            onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
            className="p-1.5 rounded-lg hover:bg-slate-100 disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg hover:bg-slate-100"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="w-11 text-center">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.0, +(s + 0.15).toFixed(2)))}
            className="p-1.5 rounded-lg hover:bg-slate-100"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="max-h-[420px] overflow-auto p-4 flex justify-center">
        <canvas ref={canvasRef} className="shadow-md rounded bg-white max-w-full h-auto" />
      </div>
    </div>
  );
};
