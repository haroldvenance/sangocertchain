import QRCode from 'qrcode';

/** Génère un data URL PNG pour affichage dans une <img>. */
export async function qrDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, { margin: 1, width: 200, errorCorrectionLevel: 'M' });
}