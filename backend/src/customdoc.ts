/**
 * Document PROPRE de l'organisme (PDF / PNG / JPEG) sur lequel on appose le QR de vérification.
 *
 * Position du QR : valeurs NORMALISÉES 0→1, origine en haut à gauche de la page VISIBLE (CropBox) :
 *   x, y  : coin supérieur gauche du QR, en fraction de la largeur / hauteur de la page
 *   size  : côté du QR (carré), en fraction de la LARGEUR de la page — bornes 0.06 … 0.40
 * Conversion PDF (origine bas-gauche, points) : côté = size·W ; x_pt = x0 + x·W ; y_pt = y0 + H − y·H − côté.
 */
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';
import QRCode from 'qrcode';
import { z } from 'zod';
import { config } from './config.js';
import { AppError } from './errors.js';
import { verifyUrl } from './pdf.js';

export const placementSchema = z.object({
  page: z.number().int().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().min(0.06).max(0.4),
  showReference: z.boolean(),
});
export type QrPlacement = z.infer<typeof placementSchema>;

const bad = (message: string, code = 'DOC_INVALID') => new AppError(400, code, message);

export type SourceMime = 'application/pdf' | 'image/png' | 'image/jpeg';

/** Type RÉEL du fichier (signature binaire), jamais l'extension ni le Content-Type déclaré. */
export function sniffMime(b: Buffer): SourceMime | null {
  if (b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

export interface NormalizedSource { pdf: Buffer; mime: SourceMime; pages: { w: number; h: number }[] }

/** Valide le fichier et le ramène à un PDF. Les images deviennent un PDF d'une page (à leur proportion). */
export async function normalizeSource(file: Buffer): Promise<NormalizedSource> {
  if (!file.length) throw bad('Fichier vide.');
  if (file.length > config.limits.customDocMaxBytes) throw new AppError(413, 'FILE_TOO_LARGE', 'Fichier trop volumineux.');
  const mime = sniffMime(file);
  if (!mime) throw bad('Format non pris en charge. Utilisez un PDF, un PNG ou un JPG.', 'DOC_UNSUPPORTED_TYPE');

  if (mime === 'application/pdf') {
    // Tout PDF illisible / chiffré / tronqué / sans catalogue doit produire un refus PROPRE (jamais une erreur 500).
    try {
      const doc = await PDFDocument.load(file, { ignoreEncryption: false, throwOnInvalidObject: true, updateMetadata: false });
      const n = doc.getPageCount();
      if (n < 1) throw bad('Le PDF ne contient aucune page.');
      if (n > config.limits.customDocMaxPages) throw bad(`Le PDF dépasse ${config.limits.customDocMaxPages} pages.`);
      const pages = doc.getPages().map((p) => {
        if (p.getRotation().angle % 360 !== 0) throw bad('Ce PDF contient des pages pivotées. Réexportez-le sans rotation.', 'DOC_ROTATED');
        const b = p.getCropBox();
        return { w: b.width, h: b.height };
      });
      return { pdf: file, mime, pages };
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw bad('Ce PDF est illisible, protégé par mot de passe ou corrompu.');
    }
  }

  // Image → PDF d'une page, aux dimensions de l'image (72 dpi ramené à 96 dpi, côté max 1600 pt).
  const doc = await PDFDocument.create();
  let img;
  try { img = mime === 'image/png' ? await doc.embedPng(file) : await doc.embedJpg(file); }
  catch { throw bad('Image illisible ou corrompue.'); }
  const k = Math.min(0.75, 1600 / Math.max(img.width, img.height));
  const w = img.width * k, h = img.height * k;
  const page = doc.addPage([w, h]);
  page.drawImage(img, { x: 0, y: 0, width: w, height: h });
  doc.setProducer('SangoCertChain');
  return { pdf: Buffer.from(await doc.save({ useObjectStreams: false })), mime, pages: [{ w, h }] };
}

/** Le QR doit exister, tenir entièrement dans la page choisie. */
export function checkPlacement(pl: QrPlacement, pages: { w: number; h: number }[]): void {
  const pg = pages[pl.page - 1];
  if (!pg) throw bad(`La page ${pl.page} n’existe pas (le document a ${pages.length} page${pages.length > 1 ? 's' : ''}).`, 'QR_PLACEMENT_INVALID');
  const eps = 1e-6;
  if (pl.x + pl.size > 1 + eps || pl.y + (pl.size * pg.w) / pg.h > 1 + eps)
    throw bad('Le QR code dépasse de la page : repositionnez-le à l’intérieur.', 'QR_PLACEMENT_INVALID');
}

/**
 * Appose le QR (ou, en aperçu, un cadre repère + filigrane « APERÇU ») sur le document source.
 * Le résultat est un NOUVEAU PDF : la source n'est jamais modifiée.
 */
export async function stampQr(source: Buffer, pl: QrPlacement, o: { publicId?: string; preview?: boolean }): Promise<Buffer> {
  const doc = await PDFDocument.load(source, { updateMetadata: false });
  const page = doc.getPage(pl.page - 1);
  const box = page.getCropBox();
  const W = box.width, H = box.height;
  const side = pl.size * W;
  const x = box.x + pl.x * W;
  const y = box.y + H - pl.y * H - side;
  const pad = side * 0.04;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Fond blanc = « zone de silence » du QR, lisible même sur un fond coloré.
  page.drawRectangle({ x: x - pad, y: y - pad, width: side + 2 * pad, height: side + 2 * pad, color: rgb(1, 1, 1) });

  if (o.preview || !o.publicId) {
    page.drawRectangle({ x, y, width: side, height: side, borderColor: rgb(0.09, 0.64, 0.29), borderWidth: 1.5, borderDashArray: [5, 3] });
    const t = 'QR', ts = side * 0.28;
    page.drawText(t, { x: x + side / 2 - bold.widthOfTextAtSize(t, ts) / 2, y: y + side / 2 - ts * 0.35, size: ts, font: bold, color: rgb(0.09, 0.64, 0.29) });
    const w = 'APERÇU', ws = Math.min(W, H) * 0.16, ww = bold.widthOfTextAtSize(w, ws);
    page.drawText(w, { x: box.x + W / 2 - (ww / 2) * Math.cos(Math.PI / 5.2), y: box.y + H / 2 - (ww / 2) * Math.sin(Math.PI / 5.2), size: ws, font: bold, color: rgb(0.8, 0.1, 0.1), opacity: 0.16, rotate: degrees(35) });
  } else {
    const png = await QRCode.toBuffer(verifyUrl(o.publicId), { margin: 1, width: 600, errorCorrectionLevel: 'M' });
    page.drawImage(await doc.embedPng(png), { x, y, width: side, height: side });
    if (pl.showReference) {
      const fs = Math.min(11, Math.max(6, side * 0.1)), tw = font.widthOfTextAtSize(o.publicId, fs);
      let ty = y - pad - fs - 1;
      if (ty < box.y + 2) ty = y + side + pad + 2; // pas de place dessous → au-dessus
      const tx = x + side / 2 - tw / 2;
      page.drawRectangle({ x: tx - 2, y: ty - 2, width: tw + 4, height: fs + 4, color: rgb(1, 1, 1) });
      page.drawText(o.publicId, { x: tx, y: ty, size: fs, font, color: rgb(0.1, 0.1, 0.1) });
    }
  }
  doc.setProducer('SangoCertChain');
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}
