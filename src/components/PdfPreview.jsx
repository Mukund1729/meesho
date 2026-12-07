import { useEffect, useRef, useState } from 'react';
import { getPdfjs } from '../lib/pdf/browserPdf.js';

export function PdfPreview({ file, pageNumber, pageCount, onPage }) {
  const canvasRef = useRef(null);
  const docRef = useRef(null);
  const [status, setStatus] = useState('Opening preview…');

  useEffect(() => {
    let cancelled = false;
    let task;
    setStatus('Opening preview…');
    (async () => {
      try {
        const pdfjs = getPdfjs();
        const data = new Uint8Array(await file.arrayBuffer());
        if (cancelled) return;
        task = pdfjs.getDocument({
          data,
          disableRange: true,
          disableStream: true,
          isEvalSupported: false,
          verbosity: 0,
        });
        const doc = await task.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }
        docRef.current = doc;
        setStatus('');
      } catch (error) {
        if (!cancelled) setStatus(error.message || 'Preview is unavailable for this file.');
      }
    })();
    return () => {
      cancelled = true;
      docRef.current?.destroy?.();
      docRef.current = null;
      task?.destroy?.();
    };
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || status) return undefined;
    (async () => {
      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        const view = page.getViewport({ scale: Math.min(1.35, 340 / base.width) });
        canvas.width = Math.ceil(view.width);
        canvas.height = Math.ceil(view.height);
        const context = canvas.getContext('2d');
        await page.render({ canvasContext: context, viewport: view }).promise;
        page.cleanup?.();
      } catch (error) {
        if (!cancelled) setStatus(error.message || 'This page could not be previewed.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [file, pageNumber, status]);

  return (
    <div>
      <div className="flex min-h-52 items-center justify-center overflow-hidden rounded-xl bg-stone-100">
        {status ? <p className="px-4 text-sm text-stone-500">{status}</p> : null}
        <canvas ref={canvasRef} className={status ? 'hidden' : 'max-h-[420px] w-auto'} />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <button type="button" className="btn btn-ghost" disabled={pageNumber <= 1} onClick={() => onPage(pageNumber - 1)}>
          Previous
        </button>
        <label className="font-mono text-xs text-stone-500">
          Page
          <input
            className="field ml-2 inline-block w-16 py-1"
            type="number"
            min={1}
            max={pageCount}
            value={pageNumber}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (next >= 1 && next <= pageCount) onPage(next);
            }}
          />
          <span className="ml-2">of {pageCount}</span>
        </label>
        <button type="button" className="btn btn-ghost" disabled={pageNumber >= pageCount} onClick={() => onPage(pageNumber + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
