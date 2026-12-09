import { useEffect, useRef, useState } from 'react';
import { plural } from '../lib/format.js';
import { validatePdf } from '../lib/pdf/validate.js';
import { extractPdfFile } from '../lib/pdf/runExtract.js';
import { buildPartnerPdfs } from '../lib/courier/split.js';
import { mergePdfBytes } from '../lib/pdf/merge.js';
import { ProgressPanel } from './ProgressPanel.jsx';
import { Alert } from './ui.jsx';

export function CouriersView() {
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState('');
  const [sources, setSources] = useState([]);
  const [phase, setPhase] = useState('idle');
  const [progress, setProgress] = useState({ current: 0, total: 0, message: '' });
  const [error, setError] = useState('');
  const [files, setFiles] = useState([]);
  const [other, setOther] = useState([]);
  const cancelRef = useRef(false);
  const urlsRef = useRef([]);

  useEffect(() => () => {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function remember(next) {
    urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    urlsRef.current = next.map((item) => item.url).filter(Boolean);
    setFiles(next);
  }

  async function takeFiles(list) {
    const picked = [...(list || [])].filter(Boolean);
    if (!picked.length) return;
    cancelRef.current = false;
    setError('');
    setOther([]);
    setSources(picked.map((file) => file.name));
    remember([]);
    setFileName(picked.length === 1 ? picked[0].name : `${picked.length} PDFs`);
    setPhase('reading');
    setProgress({ current: 0, total: picked.length, message: 'Checking the PDFs' });
    try {
      const parts = [];
      for (const pickedFile of picked) {
        const bytes = new Uint8Array(await pickedFile.arrayBuffer());
        await validatePdf(bytes);
        parts.push(bytes);
      }
      const merged = picked.length === 1 ? parts[0] : await mergePdfBytes(parts);
      const file = new File([merged], 'labels.pdf', { type: 'application/pdf' });
      const pages = await extractPdfFile(file, {
        shouldCancel: () => cancelRef.current,
        onProgress: (update) => setProgress({
          current: update.current,
          total: update.total,
          message: 'Reading labels',
        }),
      });
      if (cancelRef.current) {
        setPhase('idle');
        return;
      }
      setProgress({ current: 1, total: 1, message: 'Copying original pages' });
      const result = await buildPartnerPdfs(merged, pages);
      remember(result.files.map((item) => ({
        ...item,
        bytes: undefined,
        url: item.bytes ? URL.createObjectURL(new Blob([item.bytes], { type: 'application/pdf' })) : '',
      })));
      setOther(result.other);
      setPhase('ready');
    } catch (caught) {
      setPhase('idle');
      setError(caught.message || 'Could not split this PDF.');
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header>
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-stone-500">Delivery partners</p>
        <h2 className="mt-1 text-3xl font-semibold tracking-tight">Xpressbees and Delhivery</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          This page is separate from the sorting desk. Drop one or more label PDFs. They are joined first, then split into one Xpressbees file and one Delhivery file. The labels are copied as printed.
        </p>
      </header>

      {error ? <Alert>{error}</Alert> : null}
      {phase === 'reading' ? (
        <ProgressPanel
          progress={progress}
          cancellable
          onCancel={() => {
            cancelRef.current = true;
          }}
        />
      ) : null}

      <label
        className={`panel block cursor-pointer border-dashed px-6 py-10 text-center ${dragOver ? 'border-stamp' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          takeFiles(event.dataTransfer.files);
        }}
      >
        <input
          className="sr-only"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={(event) => {
            takeFiles(event.target.files);
            event.target.value = '';
          }}
        />
        <p className="text-lg font-semibold">Drop one or more label PDFs</p>
        <p className="mt-2 text-sm text-stone-600">Two accounts are merged, then split by courier.</p>
        <span className="btn btn-primary mt-5">Choose PDFs</span>
      </label>

      {phase === 'ready' ? (
        <section className="flex flex-col gap-3">
          <p className="text-sm text-stone-600">{fileName}</p>
          {sources.length > 1 ? (
            <ul className="text-sm text-stone-600">
              {sources.map((name) => <li key={name}>{name}</li>)}
            </ul>
          ) : null}
          {files.map((item) => (
            <article key={item.id} className="panel flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <h3 className="text-lg font-semibold">{item.name}</h3>
                <p className="mt-1 text-sm text-stone-600">
                  {item.labels ? `${plural(item.labels, 'label')} · ${item.verified ? 'Verified' : 'Check the page count'}` : 'No labels for this partner'}
                </p>
              </div>
              {item.url ? (
                <a className="btn btn-primary" href={item.url} download={item.fileName}>Download {item.fileName}</a>
              ) : null}
            </article>
          ))}
          {other.length ? (
            <Alert tone="clay">
              {plural(other.length, 'label')} did not name Xpressbees or Delhivery. Those pages were left out of both files.
            </Alert>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
