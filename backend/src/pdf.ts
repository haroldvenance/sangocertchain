import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from './config.js';

export interface CertificateRender {
  publicId: string; organizationName: string; brandColor: string; headline: string; footer: string;
  typeName: string; beneficiaryName: string; title: string; description?: string | null;
  startDate?: string | null; endDate?: string | null; issueDate: string;
  signatoryName: string; signatoryTitle: string; grade?: string | null; preview?: boolean; publicPreview?: boolean;

  orgRccm?: string | null;
  orgNiu?: string | null;
  orgBp?: string | null;
  orgContact?: string | null;
  orgAddress?: string | null;
  orgLogoUrl?: string | null;
  orgTagline?: string | null;
  signatureUrl?: string | null;
  stampUrl?: string | null;
  hash?: string | null;

  domain?: string | null;
  missions?: string | null;
  academicInstitution?: string | null;
  academicMajor?: string | null;
  duration?: string | null;
  level?: string | null;
  skills?: string | null;
  
  showStamp?: boolean;
}

type Doc = PDFKit.PDFDocument;
type Seg = { t: string; bold?: boolean; color?: string };

const DESIGN_W = 1491;
const INK = '#111827';
const GRAY = '#4B5563';
const GREEN = '#7BC62D';
const LILAC_BG = '#F7F4FD';
const LILAC_LINE = '#D9CFF0';
const CITY = 'Douala';
const COUNTRY = 'Cameroun';

const fr = (d?: string | null) => {
  if (!d) return '—';
  if (d === 'DATE À RENSEIGNER') return d;
  const date = new Date(d + 'T00:00:00Z');
  if (isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
const frCap = (d?: string | null) => fr(d).replace(/\b(\p{L})(\p{L}+)/gu, (m, a, b) => (m.length > 2 ? a.toUpperCase() + b : m));

export const verifyUrl = (publicId: string) => `${config.publicBaseUrl}/verify/${publicId}`;

const mix = (a: string, b: string, t: number) => {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return '#' + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('');
};

async function loadImage(url?: string | null): Promise<Buffer | null> {
  if (!url) return null;
  try {
    if (url.startsWith('data:')) {
      const b64 = url.split(',')[1];
      return b64 ? Buffer.from(b64, 'base64') : null;
    }
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function drawImage(doc: Doc, buf: Buffer | null, x: number, y: number, opts: PDFKit.Mixins.ImageOption): boolean {
  if (!buf) return false;
  try { doc.image(buf, x, y, opts); return true; } catch { return false; }
}

function T(doc: Doc, str: string, x: number | PDFKit.Mixins.TextOptions, y?: number, o: PDFKit.Mixins.TextOptions = {}) {
  if (typeof x === 'object') {
    doc.text(str, { height: 5000, ...x });
  } else {
    doc.text(str, x, y as number, { height: 5000, ...o });
  }
}

const font = (doc: Doc, size: number, bold = false) => doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size);
const topFor = (center: number, size: number) => center - 0.36 * size;

function fit(doc: Doc, str: string, maxW: number) {
  if (doc.widthOfString(str) <= maxW) return str;
  let s = str;
  while (s.length > 1 && doc.widthOfString(s + '…') > maxW) s = s.slice(0, -1);
  return s.trimEnd() + '…';
}

function rich(doc: Doc, segs: Seg[], x: number, y: number, width: number, size: number, align: 'left' | 'center' = 'left') {
  const list = segs.filter((s) => s.t);
  list.forEach((s, i) => {
    font(doc, size, !!s.bold).fillColor(s.color ?? INK);
    const o = { width, align, lineGap: 6, continued: i < list.length - 1 };
    if (i === 0) T(doc, s.t, x, y, o); else T(doc, s.t, o);
  });
  return doc.y;
}

function inPoly(x: number, y: number, poly: number[][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function star(doc: Doc, cx: number, cy: number, r: number) {
  const pts: number[][] = [];
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.42;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  doc.polygon(...(pts as [number, number][])).fill();
}

function arcText(doc: Doc, text: string, cx: number, cy: number, radius: number, size: number, bottom: boolean) {
  font(doc, size, true);
  const widths = [...text].map((c) => doc.widthOfString(c) + 1.2);
  const total = widths.reduce((a, b) => a + b, 0) / radius;
  let a = bottom ? Math.PI + total / 2 : -total / 2;
  [...text].forEach((ch, i) => {
    const w = widths[i];
    const mid = bottom ? a - w / radius / 2 : a + w / radius / 2;
    const px = cx + radius * Math.sin(mid), py = cy - radius * Math.cos(mid);
    const deg = (mid * 180) / Math.PI - (bottom ? 180 : 0);
    doc.save().translate(px, py).rotate(deg);
    doc.text(ch, -w / 2, -0.718 * size, { lineBreak: false });
    doc.restore();
    a += bottom ? -w / radius : w / radius;
  });
}

function laurel(doc: Doc, cx: number, cy: number, dir: 1 | -1, color: string) {
  const n = 9;
  doc.save();
  doc.lineWidth(2.2).strokeColor(color);
  doc.moveTo(cx + dir * 4, cy + 66);
  doc.bezierCurveTo(cx - dir * 22, cy + 30, cx - dir * 22, cy - 30, cx + dir * 6, cy - 68).stroke();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const sx = cx - dir * 17 * Math.sin(Math.PI * t) + dir * 2 * (t - 0.5);
    const sy = cy + 62 - 124 * t;
    const len = 22 - 7 * t;
    const tilt = dir * (-(t - 0.5) * 55);
    for (const side of [-1, 1]) {
      const ang = tilt + side * 38 * dir + (side === 1 ? dir * 8 : -dir * 8);
      doc.save().translate(sx, sy).rotate(ang);
      doc.ellipse(0, -len * 0.62, len * 0.3, len * 0.62).fill(color);
      doc.restore();
    }
  }
  doc.restore();
}

function infoIcon(doc: Doc, kind: string, cx: number, cy: number, color: string) {
  doc.save().strokeColor(color).fillColor(color).lineWidth(1.8).lineJoin('round').lineCap('round');
  if (kind === 'pin') {
    doc.circle(cx, cy - 3, 6).fill(color);
    doc.moveTo(cx - 5, cy).lineTo(cx, cy + 10).lineTo(cx + 5, cy).fill(color);
    doc.circle(cx, cy - 3, 2.2).fill('#FFFFFF');
  } else if (kind === 'doc') {
    doc.roundedRect(cx - 6, cy - 8, 12, 16, 1.5).stroke();
    [-3, 1, 4].forEach((dy) => doc.moveTo(cx - 3, cy + dy).lineTo(cx + 3, cy + dy).lineWidth(1.2).stroke());
  } else if (kind === 'barcode') {
    doc.rect(cx - 9, cy - 7, 18, 14).stroke();
    [-5, -2, 1, 3.5].forEach((dx) => doc.moveTo(cx + dx, cy - 3).lineTo(cx + dx, cy + 3).lineWidth(1.4).stroke());
  } else if (kind === 'mail') {
    doc.roundedRect(cx - 9, cy - 6, 18, 12, 1.5).stroke();
    doc.moveTo(cx - 8, cy - 4.5).lineTo(cx, cy + 1.5).lineTo(cx + 8, cy - 4.5).stroke();
  } else {
    doc.roundedRect(cx - 5, cy - 8, 10, 16, 2).stroke();
    doc.moveTo(cx - 1.5, cy + 5).lineTo(cx + 1.5, cy + 5).stroke();
  }
  doc.restore();
}

export async function renderCertificatePdf(r: CertificateRender): Promise<Buffer> {
  const [qr, logoBuf, sigBuf, stampBuf] = await Promise.all([
    r.preview ? Promise.resolve(null) : QRCode.toBuffer(verifyUrl(r.publicId), { margin: 1, width: 360, errorCorrectionLevel: 'M' }),
    loadImage(r.orgLogoUrl),
    loadImage(r.signatureUrl),
    loadImage(r.stampUrl),
  ]);

  const doc = new PDFDocument({
    size: 'A4', layout: 'landscape', margin: 0,
    info: { Title: `${r.typeName} — ${r.publicId}`, Author: r.organizationName, Producer: 'SangoCertChain' },
  });

  const chunks: Buffer[] = [];
  doc.on('data', (d: Buffer) => chunks.push(d));
  const finished = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));

  const S = doc.page.width / DESIGN_W;
  const DW = DESIGN_W;
  const DH = doc.page.height / S;
  doc.scale(S);

  const brand = /^#[0-9a-fA-F]{6}$/.test(r.brandColor) ? r.brandColor : '#4A0E78';
  const brandDark = mix(brand, '#000000', 0.3);
  const brandLight = mix(brand, '#FFFFFF', 0.22);

  doc.rect(0, 0, DW, DH).fill('#FFFFFF');
  const bg = doc.linearGradient(0, 0, DW, DH);
  bg.stop(0, '#FFFFFF').stop(1, '#F6F2FC');
  doc.rect(0, 0, DW, DH).fill(bg);

  const africa = [[1262, 62], [1300, 46], [1342, 48], [1378, 66], [1402, 92], [1420, 122], [1408, 152], [1388, 186],
    [1362, 216], [1346, 248], [1322, 238], [1312, 202], [1300, 172], [1274, 152], [1250, 122], [1246, 90]];
  doc.save().fillColor('#CFC4EE').opacity(0.75);
  for (let gx = 1240; gx < 1430; gx += 11.5) {
    for (let gy = 42; gy < 255; gy += 11.5) {
      if (inPoly(gx, gy, africa)) doc.circle(gx, gy, 3.3).fill();
    }
  }
  doc.restore();

  doc.path('M318,14 L346,14 C236,62 94,164 14,326 L14,300 C85,150 215,58 318,14 Z').fill(GREEN);
  const gTop = doc.linearGradient(14, 14, 250, 260);
  gTop.stop(0, brandDark).stop(1, brandLight);
  doc.path('M14,14 L322,14 C215,58 85,150 14,302 Z').fill(gTop);

  doc.path('M14,888 C70,983 300,988 760,988 C1050,988 1300,974 1477,918 L1477,935 C1300,1000 1050,1004 760,1004 C300,1004 70,1000 14,905 Z').fill(GREEN);
  const gBot = doc.linearGradient(14, 1000, DW, 1000);
  gBot.stop(0, brandDark).stop(0.5, brand).stop(1, brandDark);
  doc.path('M14,905 C70,1000 300,1004 760,1004 C1050,1004 1300,1000 1477,935 L1477,1041 L14,1041 Z').fill(gBot);

  doc.save().strokeColor('#FFFFFF').fillColor('#FFFFFF').opacity(0.45).lineWidth(1.2);
  const circuits: number[][][] = [
    [[36, 38], [36, 100], [70, 134], [70, 205]],
    [[92, 30], [92, 72], [128, 108], [128, 150]],
    [[28, 170], [58, 200], [58, 262]],
    [[40, 1022], [110, 1022], [140, 996], [215, 996]],
    [[1300, 1030], [1370, 1030], [1400, 1004], [1465, 1004]],
  ];
  circuits.forEach((pts) => {
    doc.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach((p) => doc.lineTo(p[0], p[1]));
    doc.stroke();
    const e = pts[pts.length - 1];
    doc.circle(e[0], e[1], 3.4).stroke();
    doc.circle(pts[0][0], pts[0][1], 3.4).stroke();
  });
  doc.restore();

  doc.roundedRect(8, 8, DW - 16, DH - 16, 10).lineWidth(2).strokeColor('#CDBDEB').stroke();

  /* -------------------------------- En-tête -------------------------------- */
  const logoOk = drawImage(doc, logoBuf, 306, 48, { fit: [112, 104], align: 'center', valign: 'center' });
  
  const nameMatch = r.organizationName.trim().match(/^(.*?)\s+(SARL|SAS|SASU|SA|SUARL|GIE|SCS|SNC)$/i);
  const orgMain = (nameMatch ? nameMatch[1] : r.organizationName).toUpperCase();
  const orgSuffix = nameMatch ? nameMatch[2].toUpperCase() : '';
  
  const hx = 450; 
  
  let nameSize = 46;
  font(doc, nameSize, true);
  while (doc.widthOfString(orgMain) > 330 && nameSize > 24) { nameSize -= 1; font(doc, nameSize, true); }
  doc.fillColor(brand);
  T(doc, orgMain, hx, 60, { lineBreak: false });
  let ty = 60 + nameSize * 1.05;
  if (orgSuffix) {
    font(doc, 26, true).fillColor(GRAY);
    T(doc, orgSuffix, hx, ty, { lineBreak: false, characterSpacing: 5 });
    ty += 34;
  }
  font(doc, 17).fillColor(GRAY);
  T(doc, fit(doc, r.orgTagline ?? 'Technologies numériques & Blockchain', 330), hx, ty + 2, { lineBreak: false });

  doc.moveTo(768, 36).lineTo(768, 172).lineWidth(2).strokeColor(GREEN).stroke();

  const infos = ([
    ['pin', 'Siège social', r.orgAddress],
    ['doc', 'N° RCCM', r.orgRccm],
    ['barcode', 'NIU', r.orgNiu],
    ['mail', 'BP', r.orgBp],
    ['phone', 'Contact', r.orgContact],
  ] as [string, string, string | null | undefined][]).filter((i) => !!i[2]);
  
  let cy = 55; 
  infos.forEach(([icon, label, value]) => {
    infoIcon(doc, icon, 860, cy, brand);
    font(doc, 12, true).fillColor(INK);
    const lw = doc.widthOfString(`${label} : `);
    T(doc, `${label} : `, 893, topFor(cy, 12), { lineBreak: false });
    font(doc, 12).fillColor(INK);
    T(doc, fit(doc, value as string, 1300 - 893 - lw), 893 + lw, topFor(cy, 12), { lineBreak: false });
    cy += 20; 
  });

  /* ---------------------------------- Titre --------------------------------- */
  laurel(doc, 290, 245, 1, brand);
  laurel(doc, 1196, 245, -1, brand);

  const title = r.typeName.toUpperCase();
  let tSize = 56;
  font(doc, tSize, true);
  while (doc.widthOfString(title) > 800 && tSize > 26) { tSize -= 1; font(doc, tSize, true); }
  doc.fillColor(brand);
  T(doc, title, 0, topFor(215, tSize), { width: DW, align: 'center', lineBreak: false });

  const badge = r.academicInstitution ? 'ACADÉMIQUE' : r.domain ? 'PROFESSIONNEL' : r.duration ? 'FORMATION' : '';
  if (badge) {
    font(doc, 31, true);
    const half = Math.max(200, (doc.widthOfString(badge) + 6 * badge.length * 0.5 + 90) / 2);
    const cxB = DW / 2, top = 257, h = 51, sl = 24, sw = 14, gap = 5;
    doc.polygon([cxB - half + sl, top], [cxB + half, top], [cxB + half - sl, top + h], [cxB - half, top + h]).fill(brand);
    doc.polygon([cxB - half + sl - gap - sw - 2, top], [cxB - half + sl - gap, top], [cxB - half - gap, top + h], [cxB - half - gap - sw - 2, top + h]).fill(GREEN);
    doc.polygon([cxB + half + gap, top], [cxB + half + gap + sw + 2, top], [cxB + half - sl + gap + sw + 2, top + h], [cxB + half - sl + gap, top + h]).fill(GREEN);
    doc.fillColor('#FFFFFF');
    T(doc, badge, 0, topFor(top + h / 2, 31), { width: DW, align: 'center', lineBreak: false, characterSpacing: 3 });
  }

  doc.lineWidth(1.4).strokeColor(LILAC_LINE);
  doc.moveTo(435, 343).lineTo(706, 343).stroke();
  doc.moveTo(786, 343).lineTo(1060, 343).stroke();
  doc.save().fillColor(brand).strokeColor(brand);
  doc.polygon([734, 339], [746, 330], [758, 339], [746, 348]).fill();
  doc.moveTo(739, 345).lineTo(739, 352).bezierCurveTo(743, 357, 749, 357, 753, 352).lineTo(753, 345).lineTo(746, 349).closePath().fill();
  doc.moveTo(758, 339).lineTo(758, 349).lineWidth(1.6).stroke();
  doc.restore();

  /* ---------------------------------- Corps --------------------------------- */
  const BX = 143, BW = 1210, BODY = 22;

  const orgSegs: Seg[] = [
    { t: 'Nous soussignés, ' },
    { t: r.organizationName, bold: true, color: brand },
    { t: ', société de droit camerounais' + (r.orgRccm ? ' et immatriculée au RCCM sous le numéro ' : '') },
    ...(r.orgRccm ? [{ t: r.orgRccm, bold: true }] : []),
    { t: `, représentée par son ${(r.signatoryTitle || 'gérant').toLowerCase()} ` },
    { t: r.signatoryName, bold: true },
    { t: ' ;' },
  ];
  let y = rich(doc, orgSegs, BX, topFor(388, BODY), BW, BODY);

  const who = r.academicInstitution ? "l'étudiant(e)" : r.domain ? 'le/la stagiaire' : 'le/la participant(e)';
  const p2 = y + 22;
  font(doc, BODY).fillColor(INK);
  T(doc, `Attestons que ${who} :`, BX, p2, { lineBreak: false });

  const name = r.beneficiaryName.toUpperCase();
  let nSize = 54;
  font(doc, nSize, true);
  while (doc.widthOfString(name) > 1150 && nSize > 24) { nSize -= 1; font(doc, nSize, true); }
  const nameTop = p2 + 38;
  doc.fillColor(brand);
  T(doc, name, 0, nameTop, { width: DW - 4, align: 'center', lineBreak: false });
  const ulY = nameTop + 0.718 * nSize + 13;
  doc.moveTo(DW / 2 - 76, ulY).lineTo(DW / 2 + 76, ulY).lineWidth(4).lineCap('round').strokeColor(GREEN).stroke();
  doc.lineCap('butt');

  y = ulY + 22;

  if (r.academicInstitution) {
    y = rich(doc, [
      { t: 'Inscrit(e) en ' },
      { t: (r.academicMajor || '---').toUpperCase(), bold: true, color: brand },
      { t: ` à ${r.academicInstitution}, a effectué un ` },
      { t: 'Stage Académique', bold: true, color: brand },
      { t: ' dans notre entreprise du ' },
      { t: frCap(r.startDate), bold: true, color: brand },
      { t: ' au ' },
      { t: frCap(r.endDate), bold: true, color: brand },
      { t: '.' },
    ], BX, y, BW, BODY);
  } else if (r.domain) {
    y = rich(doc, [
      { t: 'a effectué un ' },
      { t: 'stage professionnel', bold: true, color: brand },
      { t: ' au sein de notre entreprise, dans le domaine ' },
      { t: r.domain, bold: true, color: brand },
      { t: ', du ' },
      { t: frCap(r.startDate), bold: true, color: brand },
      { t: ' au ' },
      { t: frCap(r.endDate), bold: true, color: brand },
      ...(r.missions ? [{ t: ', avec pour principales missions :' }] : [{ t: '.' }]),
    ], BX, y, BW, BODY);

    if (r.missions) {
      y += 8;
      font(doc, 18);
      const lineH = 24;
      const txt = r.missions.replace(/\s+/g, ' ').trim();
      const full = doc.heightOfString(txt, { width: BW - 60, lineGap: 4 });
      const maxH = lineH * 2;
      const h = Math.min(full, maxH) + 26;
      doc.roundedRect(BX, y, BW, h, 12).lineWidth(1.4).fillAndStroke(LILAC_BG, LILAC_LINE);
      doc.rect(BX, y + 10, 5, h - 20).fill(GREEN);
      font(doc, 18).fillColor(INK);
      T(doc, txt, BX + 28, y + 13, { width: BW - 60, height: maxH, lineGap: 4, ellipsis: true });
      y += h;
    }
  } else if (r.duration) {
    font(doc, 20).fillColor(INK);
    T(doc, 'a suivi avec succès la formation intitulée :', BX, y, { width: BW, align: 'center', lineBreak: false });
    y += 28;
    let fSize = 30;
    font(doc, fSize, true);
    while (doc.widthOfString(r.title) > BW - 40 && fSize > 18) { fSize -= 1; font(doc, fSize, true); }
    doc.fillColor(brand);
    T(doc, r.title, BX, y, { width: BW, align: 'center', lineBreak: false });
    y += fSize * 1.2 + 6;

    if (r.skills) {
      font(doc, 15, true).fillColor(brand);
      const lbl = 'Compétences acquises : ';
      const lw = doc.widthOfString(lbl);
      font(doc, 15).fillColor(GRAY);
      const val = fit(doc, r.skills.replace(/\s+/g, ' '), BW - lw - 10);
      const totalW = lw + doc.widthOfString(val);
      const sx = BX + (BW - totalW) / 2;
      font(doc, 15, true).fillColor(brand);
      T(doc, lbl, sx, y, { lineBreak: false });
      font(doc, 15).fillColor(GRAY);
      T(doc, val, sx + lw, y, { lineBreak: false });
      y += 24;
    }

    const gapB = 16, boxW = (BW - gapB * 3) / 4, boxH = 48;
    const cells: [string, string][] = [
      ['PÉRIODE', `${fr(r.startDate)} - ${fr(r.endDate)}`],
      ['DURÉE', r.duration || '—'],
      ['NIVEAU', r.level || '—'],
      ['RÉSULTAT', r.grade || 'Validé'],
    ];
    cells.forEach(([label, value], i) => {
      const bx = BX + i * (boxW + gapB);
      doc.roundedRect(bx, y, boxW, boxH, 10).lineWidth(1.2).fillAndStroke(LILAC_BG, LILAC_LINE);
      font(doc, 12, true).fillColor(brand);
      T(doc, label, bx + 14, y + 7, { lineBreak: false, characterSpacing: 1.5 });
      font(doc, 16).fillColor(INK);
      T(doc, fit(doc, value, boxW - 28), bx + 14, y + 25, { lineBreak: false });
    });
    y += boxH;
  }

  let closeY = Math.max(y + 45, topFor(693, BODY));
  let closeSize = BODY;
  if (closeY > 720) { closeSize = 19; closeY = 720; }
  font(doc, closeSize).fillColor(INK);
  T(doc, 'En foi de quoi la présente attestation lui est délivrée pour servir et valoir ce que de droit.', BX, closeY, { width: BW, lineBreak: false });

  /* ------------------------------ Pied de page ------------------------------- */
  font(doc, 20, true).fillColor(INK);
  T(doc, `Fait à ${CITY}, le ${fr(r.issueDate)}`, BX, topFor(758, 20), { lineBreak: false });
  T(doc, 'La Direction,', BX, topFor(800, 20), { lineBreak: false });
  
  drawImage(doc, sigBuf, BX + 20, 812, { fit: [270, 100], valign: 'center' });
  
  font(doc, 20, true).fillColor(INK);
  T(doc, r.signatoryName, BX, topFor(922, 20), { lineBreak: false });
  font(doc, 19).fillColor(GRAY);
  T(doc, r.signatoryTitle, BX, topFor(947, 19), { lineBreak: false });

  /* -------------------------------- LE CACHET -------------------------------- */
  if (r.showStamp !== false) {
    const scx = 652, scy = 858, SR = 100;
    if (!drawImage(doc, stampBuf, scx - SR, scy - SR, { fit: [SR * 2, SR * 2], align: 'center', valign: 'center' })) {
      const sc = mix(brand, '#1E3A8A', 0.35);
      doc.save().opacity(0.9).strokeColor(sc).fillColor(sc);
      doc.circle(scx, scy, SR).lineWidth(3.2).stroke();
      doc.circle(scx, scy, SR - 8).lineWidth(1.2).stroke();
      doc.circle(scx, scy, SR - 42).lineWidth(1.6).stroke();
      
      let aSize = 19;
      const orgUp = r.organizationName.toUpperCase();
      font(doc, aSize, true);
      while ((([...orgUp].reduce((a, c) => a + doc.widthOfString(c) + 1.2, 0)) / (SR - 36)) > 2.4 && aSize > 10) { aSize -= 1; font(doc, aSize, true); }
      arcText(doc, orgUp, scx, scy, SR - 36, aSize, false);
      arcText(doc, `${CITY.toUpperCase()} - ${COUNTRY.toUpperCase()}`, scx, scy, SR - 12, 15, true);
      star(doc, scx - (SR - 25), scy, 7);
      star(doc, scx + (SR - 25), scy, 7);
      
      if (logoBuf) {
        const logoSize = 72;
        doc.save(); // Sauvegarde l'état graphique
        doc.opacity(0.85); // Applique l'opacité
        doc.image(logoBuf, scx - logoSize / 2, scy - logoSize / 2, { 
          fit: [logoSize, logoSize], 
          align: 'center', 
          valign: 'center'
        });
        doc.restore(); // Restaure l'opacité
      } else {
        font(doc, 50, true);
        T(doc, (r.organizationName.trim()[0] ?? 'S').toUpperCase(), scx - 40, scy - 52, { width: 80, align: 'center', lineBreak: false });
        font(doc, 17, true);
        T(doc, fit(doc, orgMain, 100), scx - 55, scy + 12, { width: 110, align: 'center', lineBreak: false });
        if (orgSuffix) { font(doc, 11, true); T(doc, orgSuffix, scx - 55, scy + 32, { width: 110, align: 'center', lineBreak: false }); }
      }
      doc.restore();
    }
  }

  doc.moveTo(797, 745).lineTo(797, 962).lineWidth(2).strokeColor(GREEN).stroke();

  const bx = 845, by = 748, bw = 530, bh = 212;
  doc.roundedRect(bx, by, bw, bh, 22).lineWidth(1.8).fillAndStroke('#FFFFFF', '#C4B5E6');

  const hb = { x: 948, y: 727, w: 314, h: 38 };
  doc.roundedRect(hb.x, hb.y, hb.w, hb.h, 12).fill(brand);
  doc.save().strokeColor('#FFFFFF').lineWidth(2).lineJoin('round').lineCap('round');
  const sx0 = hb.x + 32, sy0 = hb.y + 18;
  doc.moveTo(sx0, sy0 - 10).lineTo(sx0 + 9, sy0 - 6).lineTo(sx0 + 9, sy0 + 1)
    .bezierCurveTo(sx0 + 9, sy0 + 7, sx0 + 4, sy0 + 10, sx0, sy0 + 12)
    .bezierCurveTo(sx0 - 4, sy0 + 10, sx0 - 9, sy0 + 7, sx0 - 9, sy0 + 1)
    .lineTo(sx0 - 9, sy0 - 6).closePath().stroke();
  doc.moveTo(sx0 - 4, sy0 + 1).lineTo(sx0 - 1, sy0 + 4).lineTo(sx0 + 4, sy0 - 3).stroke();
  doc.restore();
  font(doc, 19, true).fillColor('#FFFFFF');
  T(doc, 'Authenticité & Vérification', hb.x + 56, topFor(hb.y + hb.h / 2, 19), { lineBreak: false });

  const qx = 882, qy = 784, qs = 136;
  if (qr) {
    doc.image(qr, qx + 8, qy + 8, { width: qs - 16 });
  } else {
    doc.rect(qx + 8, qy + 8, qs - 16, qs - 16).lineWidth(1.2).dash(5, { space: 4 }).stroke('#C4B5E6').undash();
    font(doc, 14).fillColor(GRAY);
    T(doc, 'QR code\ndisponible\naprès émission', qx + 8, qy + 38, { width: qs - 16, align: 'center', lineGap: 3 });
  }
  doc.save().strokeColor(GREEN).lineWidth(4).lineCap('round').lineJoin('round');
  const L = 26;
  doc.moveTo(qx, qy + L).lineTo(qx, qy).lineTo(qx + L, qy).stroke();
  doc.moveTo(qx + qs - L, qy).lineTo(qx + qs, qy).lineTo(qx + qs, qy + L).stroke();
  doc.moveTo(qx, qy + qs - L).lineTo(qx, qy + qs).lineTo(qx + L, qy + qs).stroke();
  doc.moveTo(qx + qs - L, qy + qs).lineTo(qx + qs, qy + qs).lineTo(qx + qs, qy + qs - L).stroke();
  doc.restore();

  doc.moveTo(1050, 800).lineTo(1050, 872).lineWidth(1).strokeColor('#E5E7EB').stroke();
  doc.circle(1097, 806, 19).fill(GREEN);
  doc.save().strokeColor('#FFFFFF').lineWidth(3.6).lineCap('round').lineJoin('round');
  doc.moveTo(1088, 807).lineTo(1094.5, 813.5).lineTo(1106.5, 799).stroke();
  doc.restore();
  font(doc, 21).fillColor(INK);
  T(doc, r.publicPreview ? 'Aperçu public' : r.preview ? 'Aperçu non émis' : 'Certificat authentifié', 1131, 785, { lineBreak: false });
  T(doc, r.publicPreview ? 'données sensibles masquées' : r.preview ? 'aucune valeur légale' : 'sur la blockchain', 1131, 810, { lineBreak: false });
  doc.moveTo(1131, 838).lineTo(1320, 838).lineWidth(1).strokeColor('#E5E7EB').stroke();

  font(doc, 18, true).fillColor(INK);
  const idLbl = 'ID : ';
  const idW = doc.widthOfString(idLbl);
  T(doc, idLbl, 1082, 848, { lineBreak: false });
  font(doc, 18).fillColor(INK);
  T(doc, fit(doc, r.publicId, 1345 - 1082 - idW), 1082 + idW, 848, { lineBreak: false });
  if (r.hash) {
    font(doc, 18, true).fillColor(INK);
    const hLbl = 'Hash : ';
    const hW = doc.widthOfString(hLbl);
    T(doc, hLbl, 1082, 874, { lineBreak: false });
    font(doc, 18).fillColor(INK);
    T(doc, `${r.hash.slice(0, 12)}…`, 1082 + hW, 874, { lineBreak: false });
  }

  doc.roundedRect(880, 916, 470, 38, 19).fill('#E9E3F8');
  doc.save().strokeColor(brand).lineWidth(2.2).lineCap('round');
  doc.translate(922, 935).rotate(-45);
  doc.roundedRect(-12, -5, 14, 10, 5).stroke();
  doc.roundedRect(-2, -5, 14, 10, 5).stroke();
  doc.restore();
  font(doc, 18).fillColor(brand);
  const link = `${config.publicBaseUrl}/verify`;
  T(doc, fit(doc, link, 380), 950, topFor(935, 18) + 1, { lineBreak: false });

  if (r.preview || r.publicPreview) {
    const watermark = r.publicPreview ? 'APERÇU PUBLIC — DONNÉES SENSIBLES MASQUÉES' : 'APERÇU';
    doc.save().rotate(-25, { origin: [DW / 2, DH / 2] }).fillColor('#C83E4D').opacity(0.12).font('Helvetica-Bold').fontSize(r.publicPreview ? 96 : 230)
      .text(fit(doc, watermark, DW - 100), 0, DH / 2 - 60, { width: DW, align: 'center', lineBreak: false, height: 5000 }).restore();
  }

  doc.end();
  return finished;
}
