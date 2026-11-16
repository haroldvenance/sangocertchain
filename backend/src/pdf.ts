import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { config } from './config.js';

export interface CertificateRender {
  publicId: string; organizationName: string; brandColor: string; headline: string; footer: string;
  typeName: string; beneficiaryName: string; title: string; description?: string | null;
  startDate?: string | null; endDate?: string | null; issueDate: string;
  signatoryName: string; signatoryTitle: string; grade?: string | null; preview?: boolean;
}
const fr = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const verifyUrl = (publicId: string) => `${config.publicBaseUrl}/verify/${publicId}`;

export async function renderCertificatePdf(r: CertificateRender): Promise<Buffer> {
  // En aperçu, le certificat n'a pas encore d'identifiant définitif : aucun QR
  // scannable n'est dessiné (l'URL /verify/SC-APERCU serait invalide).
  const qr = r.preview
    ? null
    : await QRCode.toBuffer(verifyUrl(r.publicId), { margin: 1, width: 240, errorCorrectionLevel: 'M' });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: { Title: `${r.typeName} — ${r.publicId}`, Author: r.organizationName, Producer: 'SangoCertChain', Creator: 'SangoCertChain' } });
  const chunks: Buffer[] = [];
  doc.on('data', (d: Buffer) => chunks.push(d));
  const finished = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
  const W = doc.page.width, H = doc.page.height, brand = /^#[0-9a-fA-F]{6}$/.test(r.brandColor) ? r.brandColor : '#173B67';

  doc.rect(0, 0, W, H).fill('#FFFFFF');
  doc.rect(24, 24, W - 48, H - 48).lineWidth(2).stroke(brand);
  doc.rect(32, 32, W - 64, H - 64).lineWidth(0.5).stroke('#16A6A1');
  doc.fillColor(brand).font('Helvetica-Bold').fontSize(13).text(r.organizationName.toUpperCase(), 60, 60, { width: W - 120, align: 'center' });
  doc.fontSize(34).text(r.headline.toUpperCase(), 60, 100, { width: W - 120, align: 'center', characterSpacing: 4 });
  doc.fillColor('#667085').font('Helvetica').fontSize(13).text(r.typeName, 60, 148, { width: W - 120, align: 'center' });
  doc.fillColor('#202B38').fontSize(12).text('est décerné(e) à', 60, 185, { width: W - 120, align: 'center' });
  doc.fillColor(brand).font('Helvetica-Bold').fontSize(30).text(r.beneficiaryName, 60, 205, { width: W - 120, align: 'center' });
  doc.fillColor('#202B38').font('Helvetica').fontSize(14).text(r.title, 90, 255, { width: W - 180, align: 'center' });
  let y = 255 + doc.heightOfString(r.title, { width: W - 180 }) + 10;
  const period = r.startDate && r.endDate ? `Période : du ${fr(r.startDate)} au ${fr(r.endDate)}` : r.endDate ? `Jusqu’au ${fr(r.endDate)}` : '';
  if (period) { doc.fillColor('#667085').fontSize(11).text(period, 90, y, { width: W - 180, align: 'center' }); y += 20; }
  if (r.grade) { doc.fillColor('#202B38').fontSize(11).text(`Mention : ${r.grade}`, 90, y, { width: W - 180, align: 'center' }); y += 20; }
  if (r.description) doc.fillColor('#667085').fontSize(10).text(r.description, 110, y, { width: W - 220, align: 'center', height: 48 });

  doc.fillColor('#202B38').fontSize(11).text(`Fait le ${fr(r.issueDate)}`, 60, H - 150, { width: 300 });
  doc.font('Helvetica-Bold').text(r.signatoryName, 60, H - 125, { width: 300 });
  doc.font('Helvetica').fillColor('#667085').text(r.signatoryTitle, 60, H - 108, { width: 300 });

  if (qr) {
    doc.image(qr, W - 190, H - 190, { width: 110 });
    doc.fillColor('#202B38').font('Helvetica-Bold').fontSize(9).text(r.publicId, W - 215, H - 76, { width: 160, align: 'center' });
  } else {
    // Placeholder visuel : le QR n'apparaît qu'après émission.
    doc.rect(W - 190, H - 190, 110, 110).lineWidth(1).stroke('#E4E9F0');
    doc.fillColor('#667085').font('Helvetica').fontSize(9)
       .text('QR code\ndisponible\naprès émission', W - 190, H - 140, { width: 110, align: 'center' });
  }

  doc.font('Helvetica').fillColor('#667085').fontSize(8).text(r.footer, 60, H - 62, { width: W - 300 });
  doc.text(`Vérification : ${config.publicBaseUrl}/verify`, 60, H - 50, { width: W - 300 });

  if (r.preview) {
    doc.save().rotate(-25, { origin: [W / 2, H / 2] }).fillColor('#C83E4D').opacity(0.18).font('Helvetica-Bold').fontSize(80)
      .text('APERÇU', 0, H / 2 - 40, { width: W, align: 'center' }).restore();
  }
  doc.end();
  return finished;
}