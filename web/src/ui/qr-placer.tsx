import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { qrDataUrl } from '../public/qr';
import { useTranslation } from '../i18n';
import { Icon } from './icons';

/**
 * Position du QR de vérification sur le document de l'organisme.
 * Toutes les valeurs sont NORMALISÉES (0 → 1), repère en haut à gauche de la page :
 *   x, y : coin supérieur gauche du QR, en fraction de la largeur / hauteur de la page
 *   size : côté du QR, en fraction de la LARGEUR de la page (le QR est carré)
 * Le backend convertit en points PDF : xPt = x·largeurPt, yPt = y·hauteurPt, côtéPt = size·largeurPt.
 */
export interface QrPlacement {
  page: number; // 1-based
  x: number;
  y: number;
  size: number;
  showReference: boolean; // afficher la référence (SCC-…) sous le QR
}

export const DEFAULT_PLACEMENT: QrPlacement = { page: 1, x: 0.78, y: 0.78, size: 0.14, showReference: true };
export const QR_MIN = 0.06;
export const QR_MAX = 0.4;
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_DOC = ['application/pdf', 'image/png', 'image/jpeg'];
const SAMPLE_URL = 'https://sangocertchain.sangotech.net/verify/SCC-2026-000000';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Rend la page `pageNo` d'un PDF dans un canvas. Charge pdf.js à la demande (hors bundle initial). */
async function renderPdfPage(
  data: ArrayBuffer,
  pageNo: number,
  canvas: HTMLCanvasElement,
  targetWidth: number,
): Promise<{ pages: number; widthPt: number; heightPt: number }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
  const page = await doc.getPage(clamp(pageNo, 1, doc.numPages));
  const base = page.getViewport({ scale: 1 });
  const scale = (targetWidth * (window.devicePixelRatio || 1)) / base.width;
  const vp = page.getViewport({ scale });
  canvas.width = Math.floor(vp.width);
  canvas.height = Math.floor(vp.height);
  await page.render({ canvas, viewport: vp }).promise;
  return { pages: doc.numPages, widthPt: base.width, heightPt: base.height };
}

export function QrPlacer({
  file,
  value,
  onChange,
}: {
  file: File;
  value: QrPlacement;
  onChange: (v: QrPlacement) => void;
}) {
  const { lang } = useTranslation();
  const fr = lang === 'fr';
  const isPdf = file.type === 'application/pdf';

  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgUrl, setImgUrl] = useState<string | null>(null);
  const [qrImg, setQrImg] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const [pageW, setPageW] = useState<number | null>(null); // largeur de la page en points (PDF) → cm
  const [ratio, setRatio] = useState(1.414); // hauteur / largeur de la page affichée
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const drag = useRef<null | { mode: 'move' | 'resize'; px: number; py: number; v: QrPlacement; w: number; h: number }>(null);

  // QR d'exemple (visuel uniquement : le vrai QR est apposé par le serveur)
  useEffect(() => {
    let alive = true;
    qrDataUrl(SAMPLE_URL).then((u) => alive && setQrImg(u)).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  // Image : URL d'objet
  useEffect(() => {
    if (isPdf) return;
    const u = URL.createObjectURL(file);
    setImgUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file, isPdf]);

  // PDF : rendu de la page courante
  const buf = useRef<{ file: File; data: ArrayBuffer } | null>(null);
  useEffect(() => {
    if (!isPdf) return;
    let alive = true;
    setStatus('loading');
    (async () => {
      try {
        if (!buf.current || buf.current.file !== file) buf.current = { file, data: await file.arrayBuffer() };
        const w = stageRef.current?.clientWidth || 640;
        const r = await renderPdfPage(buf.current.data, value.page, canvasRef.current!, w);
        if (!alive) return;
        setPages(r.pages);
        setPageW(r.widthPt);
        setRatio(r.heightPt / r.widthPt);
        setStatus('ready');
      } catch {
        if (alive) setStatus('error');
      }
    })();
    return () => { alive = false; };
  }, [file, isPdf, value.page]);

  const set = useCallback((p: Partial<QrPlacement>) => {
    const n = { ...value, ...p };
    n.size = clamp(n.size, QR_MIN, QR_MAX);
    // le QR reste entièrement dans la page (hauteur du QR = size / ratio en fraction de hauteur)
    n.x = clamp(n.x, 0, 1 - n.size);
    n.y = clamp(n.y, 0, 1 - n.size / ratio);
    onChange(n);
  }, [value, onChange, ratio]);

  const onDown = (mode: 'move' | 'resize') => (e: RPointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    drag.current = { mode, px: e.clientX, py: e.clientY, v: value, w: r.width, h: r.height };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  };
  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.px) / d.w;
    const dy = (e.clientY - d.py) / d.h;
    if (d.mode === 'move') set({ x: d.v.x + dx, y: d.v.y + dy });
    else set({ size: d.v.size + Math.max(dx, dy * ratio) });
  };
  const onUp = () => { drag.current = null; };

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const m: Record<string, Partial<QrPlacement>> = {
      ArrowLeft: { x: value.x - step }, ArrowRight: { x: value.x + step },
      ArrowUp: { y: value.y - step }, ArrowDown: { y: value.y + step },
      '+': { size: value.size + step / 2 }, '=': { size: value.size + step / 2 }, '-': { size: value.size - step / 2 },
    };
    if (m[e.key]) { e.preventDefault(); set(m[e.key]); }
  };

  const cm = useMemo(() => (pageW ? (value.size * pageW / 72) * 2.54 : null), [pageW, value.size]);
  const small = cm !== null ? cm < 2 : value.size < 0.1;
  const pct = (n: number) => Math.round(n * 100);

  const corner = (c: 'tl' | 'tr' | 'bl' | 'br') => {
    const m = 0.04;
    set({
      x: c.endsWith('l') ? m : 1 - value.size - m,
      y: c.startsWith('t') ? m : 1 - value.size / ratio - m,
    });
  };

  return (
    <div className="qrp">
      <div className="qrp-stage-wrap">
        <div className="qrp-stage" ref={stageRef} style={{ aspectRatio: `1 / ${ratio}` }}>
          {isPdf ? (
            <canvas ref={canvasRef} className="qrp-page" />
          ) : (
            imgUrl && (
              <img
                className="qrp-page"
                src={imgUrl}
                alt=""
                onLoad={(e) => {
                  const i = e.currentTarget;
                  setRatio(i.naturalHeight / i.naturalWidth);
                  setStatus('ready');
                }}
                onError={() => setStatus('error')}
              />
            )
          )}

          {status === 'loading' && <div className="qrp-overlay">{fr ? 'Chargement de l’aperçu…' : 'Loading preview…'}</div>}
          {status === 'error' && (
            <div className="qrp-overlay err">
              {fr ? 'Impossible d’afficher ce document. Vérifiez qu’il n’est pas protégé ou corrompu.' : 'Unable to display this document. Check it is not protected or corrupted.'}
            </div>
          )}

          {status === 'ready' && (
            <div
              className={`qrp-box${small ? ' small' : ''}`}
              style={{ left: `${value.x * 100}%`, top: `${value.y * 100}%`, width: `${value.size * 100}%`, aspectRatio: '1 / 1' }}
              role="slider"
              tabIndex={0}
              aria-label={fr ? 'Position du QR code. Flèches : déplacer, + et − : redimensionner.' : 'QR code position. Arrows: move, + and −: resize.'}
              aria-valuetext={`x ${pct(value.x)}%, y ${pct(value.y)}%, ${pct(value.size)}%`}
              onPointerDown={onDown('move')}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onKeyDown={onKey}
            >
              {qrImg ? <img src={qrImg} alt="" draggable={false} /> : <span className="qrp-ph" />}
              {value.showReference && <span className="qrp-ref">SCC-2026-000000</span>}
              <span
                className="qrp-handle"
                onPointerDown={onDown('resize')}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onPointerCancel={onUp}
                aria-hidden="true"
              />
            </div>
          )}
        </div>
      </div>

      <div className="qrp-side">
        <h4>{fr ? 'Emplacement du QR code' : 'QR code placement'}</h4>
        <p className="muted small">
          {fr
            ? 'Glissez le QR code sur le document, ou utilisez les flèches du clavier. La poignée en bas à droite le redimensionne.'
            : 'Drag the QR code onto the document, or use the arrow keys. The bottom-right handle resizes it.'}
        </p>

        {isPdf && pages > 1 && (
          <div className="field">
            <label htmlFor="qrp-page">{fr ? 'Page' : 'Page'}</label>
            <select id="qrp-page" value={value.page} onChange={(e) => onChange({ ...value, page: Number(e.target.value) })}>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{fr ? `Page ${n} sur ${pages}` : `Page ${n} of ${pages}`}</option>
              ))}
            </select>
          </div>
        )}

        <div className="qrp-corners" role="group" aria-label={fr ? 'Positions rapides' : 'Quick positions'}>
          {([['tl', fr ? 'Haut gauche' : 'Top left'], ['tr', fr ? 'Haut droite' : 'Top right'], ['bl', fr ? 'Bas gauche' : 'Bottom left'], ['br', fr ? 'Bas droite' : 'Bottom right']] as const).map(([c, label]) => (
            <button key={c} type="button" className="btn secondary sm" onClick={() => corner(c)}>{label}</button>
          ))}
        </div>

        <div className="field">
          <label htmlFor="qrp-size">
            {fr ? 'Taille' : 'Size'} — {pct(value.size)} %{cm !== null && ` (≈ ${cm.toFixed(1)} cm)`}
          </label>
          <input
            id="qrp-size"
            type="range"
            min={QR_MIN * 100}
            max={QR_MAX * 100}
            step={0.5}
            value={value.size * 100}
            onChange={(e) => set({ size: Number(e.target.value) / 100 })}
          />
        </div>

        {small && (
          <div className="alert warning" role="status">
            <Icon name="alert" size={16} />
            <span>{fr ? 'QR code petit : privilégiez au moins 2 cm de côté pour qu’il soit lisible au téléphone.' : 'Small QR code: use at least 2 cm so phones can read it.'}</span>
          </div>
        )}

        <label className="check">
          <input type="checkbox" checked={value.showReference} onChange={(e) => onChange({ ...value, showReference: e.target.checked })} />
          <span>{fr ? 'Afficher la référence du certificat sous le QR' : 'Show the certificate reference under the QR'}</span>
        </label>

        <p className="muted small" style={{ marginTop: 12 }}>
          {fr
            ? 'Laissez la zone du QR vide (sans texte ni logo). Le QR réel est ajouté à l’émission ; le document final est ensuite empreinté et ancré sur la blockchain.'
            : 'Keep the QR area empty (no text or logo). The real QR is added at issuance; the final document is then hashed and anchored on the blockchain.'}
        </p>
      </div>
    </div>
  );
}

/** Contrôle du fichier choisi (type + taille). Retourne un message d'erreur ou null. */
export function validateDocFile(f: File, fr: boolean): string | null {
  if (!ACCEPTED_DOC.includes(f.type)) return fr ? 'Format non pris en charge. Utilisez un PDF, un PNG ou un JPG.' : 'Unsupported format. Use a PDF, PNG or JPG.';
  if (f.size > MAX_DOC_BYTES) return fr ? 'Fichier trop volumineux (10 Mo maximum).' : 'File too large (10 MB max).';
  return null;
}
