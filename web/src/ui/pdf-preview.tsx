import { useEffect, useRef, useState } from 'react';

/** PDF.js preview renders pages to canvas, including on browsers without an embedded PDF viewer. */
export function PdfPreview({ src, title, className }: { src: string; title: string; className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    let doc: any;
    let active = true;
    setStatus('loading');

    (async () => {
      try {
        const response = await fetch(src, { credentials: 'include', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.arrayBuffer();
        if (new TextDecoder().decode(data.slice(0, 5)) !== '%PDF-') throw new Error('Réponse non PDF');

        const pdfjs = await import('pdfjs-dist');
        const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
        const host = hostRef.current;
        if (!host || !active) return;
        host.replaceChildren();

        const width = Math.max(280, host.clientWidth - 24);
        for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
          const page = await doc.getPage(pageNo);
          const base = page.getViewport({ scale: 1 });
          const scale = Math.min(width / base.width, 1.5);
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const viewport = page.getViewport({ scale: scale * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          canvas.style.width = `${Math.ceil(viewport.width / dpr)}px`;
          canvas.style.height = `${Math.ceil(viewport.height / dpr)}px`;
          canvas.style.display = 'block';
          canvas.style.maxWidth = '100%';
          canvas.style.border = '1px solid #e4def0';
          canvas.style.borderRadius = '5px';
          canvas.style.boxShadow = '0 3px 14px rgba(47, 21, 75, 0.12)';
          canvas.setAttribute('aria-label', `${title}, page ${pageNo}`);
          canvas.setAttribute('role', 'img');
          host.append(canvas);
          await page.render({ canvas, viewport }).promise;
          if (!active) return;
        }
        if (active) setStatus('ready');
      } catch (error) {
        if (active && (error as Error)?.name !== 'AbortError') setStatus('error');
      }
    })();

    return () => {
      active = false;
      controller.abort();
      if (doc) void doc.destroy();
    };
  }, [src, title]);

  return <div className={className}>
    {status === 'loading' && <p className="muted small" role="status">Chargement du certificat…</p>}
    {status === 'error' && <p className="small" role="alert">Le certificat ne peut pas être affiché pour le moment. Réessayez dans quelques instants.</p>}
    <div ref={hostRef} aria-label={title} style={{ display: status === 'error' ? 'none' : 'grid', justifyItems: 'center', gap: 16, maxHeight: '75vh', overflow: 'auto', padding: 12, border: '1px solid #e4def0', borderRadius: 10, background: '#f7f4fb' }} />
  </div>;
}
