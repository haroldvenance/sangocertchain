import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { sys } from '../db.js';
import { log } from '../logger.js';
import { PermanentJobError } from '../errors.js';

const T: Record<string, (d: any) => { subject: string; text: string }> = {
  certificate_issued: (d) => ({ subject: `Votre certificat « ${d.title} » a été émis`,
    text: `Bonjour,\n\n${d.org} a émis le certificat « ${d.title} » à votre intention.\nRéférence publique : ${d.publicId}\nVérification : ${config.publicBaseUrl}/verify/${d.publicId}\n\nSangoCertChain` }),
  certificate_anchored: (d) => ({ subject: `Votre certificat « ${d.title} » est ancré et vérifiable`,
    text: `Bonjour,\n\n${d.org} a émis le certificat « ${d.title} » et son ancrage blockchain est confirmé.\nRéférence publique : ${d.publicId}\nVérification : ${config.publicBaseUrl}/verify/${d.publicId}\n\nSangoCertChain` }),
  certificate_revoked: (d) => ({ subject: `Certificat ${d.publicId} révoqué`, text: `Le certificat ${d.publicId} a été révoqué par ${d.org}.\nMotif : ${d.reason}` }),
  org_validated: (d) => ({ subject: 'Votre organisme est validé', text: `Bonjour,\n\n${d.org} est validé. Vous pouvez désormais émettre des certificats : ${config.publicBaseUrl}/app\n\nSangoCertChain` }),
  org_rejected: (d) => ({ subject: 'Votre demande d’organisme n’a pas été retenue', text: `Bonjour,\n\nLa demande de ${d.org} n’a pas été validée.\nMotif : ${d.reason}\n\nSangoCertChain` }),
  invitation: (d) => ({ subject: `Invitation à rejoindre ${d.org} sur SangoCertChain`, text: `Bonjour,\n\nVous êtes invité(e) à rejoindre ${d.org}.\nActivez votre accès : ${config.publicBaseUrl}/invitation/${d.token}\nCe lien expire dans 7 jours.\n\nSangoCertChain` }),
  password_reset: (d) => ({ subject: 'Réinitialisation de mot de passe', text: `Pour choisir un nouveau mot de passe : ${config.publicBaseUrl}/reset/${d.token}\nCe lien expire dans 1 heure. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.` }),
  portal_password_reset: (d) => ({ subject: 'Réinitialisation du mot de passe de votre espace bénéficiaire', text: `Pour choisir un nouveau mot de passe pour votre espace bénéficiaire : ${config.publicBaseUrl}/espace/reset/${d.token}\nCe lien expire dans 1 heure. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.` }),
  portal_link: (d) => ({ subject: `Accès à vos certificats — ${d.org}`, text: `Bonjour,\n\nConsultez vos certificats : ${config.publicBaseUrl}/mes-certificats/${d.token}\nLien valable jusqu’au ${d.expires}.` }),
  portal_activation: (d) => ({ subject: `Votre espace personnel SangoCertChain — ${d.org}`,
    text: `Bonjour ${d.name},\n\n${d.org} vous a créé un accès à votre espace personnel, où vous retrouverez tous vos certificats.\nVotre identifiant : ${d.identifier}\nActivez votre compte : ${config.publicBaseUrl}/espace/activation/${d.token}\nCe lien est valable ${d.days} jours et ne peut être utilisé qu’une fois.\n\nSangoCertChain` }),
  identity_review_resolved: (d) => ({ subject: 'Votre demande de vérification d’identité a été traitée',
    text: d.decision === 'MERGE'
      ? `Bonjour,\n\nVotre demande concernant ${d.name} a été validée : la personne existe déjà sur SangoCertChain et a été rattachée à votre organisme.${d.note ? `\nNote : ${d.note}` : ''}\n\nSangoCertChain`
      : `Bonjour,\n\nVotre demande concernant ${d.name} a été examinée : il s’agit de personnes différentes. Vous pouvez créer la fiche en confirmant explicitement l’homonymie.${d.note ? `\nNote : ${d.note}` : ''}\n\nSangoCertChain` }),
  billing_proof_received: (d) => ({ subject: `Paiement à vérifier — facture ${d.invoiceNumber}`,
    text: `Une preuve de paiement a été envoyée par ${d.org}.\nFacture : ${d.invoiceNumber}\n\nOuvrez l’administration SangoCertChain pour vérifier la transaction et traiter la demande.` }),
  billing_payment_approved: (d) => ({ subject: `Paiement confirmé — facture ${d.invoiceNumber}`,
    text: `Bonjour,\n\nLe paiement de la facture ${d.invoiceNumber} a été vérifié. ${d.credits} crédits ont été ajoutés à votre compte.\n\nSangoCertChain` }),
  billing_payment_rejected: (d) => ({ subject: `Vérification du paiement — facture ${d.invoiceNumber}`,
    text: `Bonjour,\n\nLa preuve de paiement de la facture ${d.invoiceNumber} n’a pas pu être validée.${d.note ? `\nMotif : ${d.note}` : ''}\nVous pouvez soumettre une nouvelle preuve depuis Crédits & facturation.\n\nSangoCertChain` }),
  anchor_failed: (d) => ({ subject: `[SangoCertChain] Ancrage en échec — ${d.publicId}`, text: `L’ancrage de ${d.publicId} a échoué après plusieurs tentatives (${d.code}). Intervention requise.` }),
};
export const TEMPLATE_NAMES = Object.keys(T);
export const isKnownTemplate = (name: string): name is keyof typeof T => name in T;

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
function emailHtml(subject: string, text: string, brand: { name: string; color: string; logoUrl?: string | null }) {
  const color = /^#[0-9a-fA-F]{6}$/.test(brand.color) ? brand.color : '#4A0E78';
  let logoUrl: string | null = null;
  try {
    const candidate = brand.logoUrl ? new URL(brand.logoUrl, config.publicBaseUrl) : null;
    if (candidate && (candidate.protocol === 'https:' || candidate.protocol === 'http:')) logoUrl = candidate.toString();
  } catch { /* invalid or missing logo URL: use the text brand name */ }
  const lines = text.split('\n');
  const content = lines.map((line) => {
    const value = line.trim();
    if (!value) return '<div style="height:10px;line-height:10px">&nbsp;</div>';
    const match = value.match(/^(.*?)(https:\/\/[^\s]+)\s*$/);
    if (match) {
      const label = match[1].replace(/[:：\s]+$/, '').trim();
      const action = /mot de passe/i.test(label) ? 'Choisir un nouveau mot de passe'
        : /activez|activer/i.test(label) ? 'Activer mon compte'
          : /vérification|vérifier/i.test(label) ? 'Vérifier le certificat'
            : /consultez|certificats/i.test(label) ? 'Accéder à mes certificats'
              : label || 'Ouvrir le lien sécurisé';
      const intro = label && !/^(?:pour choisir|activez|activer|vérification|consultez)/i.test(label)
        ? `<p style="margin:0 0 12px;color:#263044;font:15px/1.6 Arial,Helvetica,sans-serif">${escapeHtml(label)}</p>` : '';
      return `${intro}<table role="presentation" cellspacing="0" cellpadding="0" style="margin:8px 0 18px"><tr><td bgcolor="#4A0E78" style="background:#4A0E78;border-radius:7px;border-bottom:3px solid #16a34a"><a href="${escapeHtml(match[2])}" style="display:inline-block;padding:13px 20px;color:#ffffff;text-decoration:none;font:bold 15px Arial,Helvetica,sans-serif">${escapeHtml(action)}</a></td></tr></table>`;
    }
    const safe = escapeHtml(value).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" style="color:#4A0E78;text-decoration:underline;word-break:break-word">$1</a>');
    return `<p style="margin:0 0 12px;color:#263044;font:15px/1.65 Arial,Helvetica,sans-serif">${safe}</p>`;
  }).join('');
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(brand.name)}" width="68" height="68" style="display:block;width:68px;height:68px;object-fit:contain;border:0">`
    : `<span style="font:bold 19px Arial,Helvetica,sans-serif;color:#ffffff">SangoCertChain</span>`;
  const label = brand.name === 'SangoCertChain' ? 'Plateforme de certificats vérifiables' : `${brand.name} · SangoCertChain`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f3f1fa;padding:24px 10px"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(subject)}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4def0;border-radius:14px;overflow:hidden"><tr><td bgcolor="${color}" style="padding:18px 24px;background:${color};border-bottom:6px solid #16a34a"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding:4px;background:#ffffff;border-radius:10px">${logo}</td><td style="padding-left:15px;color:#ffffff"><div style="font:bold 19px/1.3 Arial,Helvetica,sans-serif">${escapeHtml(brand.name)}</div><div style="margin-top:4px;color:#e9dcff;font:13px/1.4 Arial,Helvetica,sans-serif">${escapeHtml(label)}</div></td></tr></table></td></tr><tr><td style="height:4px;background:#83d445;font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:28px 28px 24px"><h1 style="margin:0 0 22px;color:#28103f;font:bold 22px/1.35 Arial,Helvetica,sans-serif">${escapeHtml(subject)}</h1>${content}</td></tr><tr><td style="padding:16px 28px;background:#faf9fc;border-top:1px solid #eeeaf3;color:#756b80;font:12px/1.6 Arial,Helvetica,sans-serif">Message automatique envoyé par ${escapeHtml(brand.name)} via SangoCertChain. Si vous n’êtes pas à l’origine de cette demande, vous pouvez ignorer cet e-mail.</td></tr></table></body></html>`;
}

let transport: nodemailer.Transporter | undefined;
export async function sendMail(m: { to: string; subject: string; text: string; html?: string }) {
  if (!config.smtp.host) throw new Error('SMTP non configuré');
  transport ??= nodemailer.createTransport({
    host: config.smtp.host, port: config.smtp.port, secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    connectionTimeout: config.smtp.connectionTimeoutMs,
    socketTimeout: config.smtp.socketTimeoutMs,
  });
  await transport.sendMail({ from: config.smtp.from, ...m });
}

export async function sendNotification(p: { orgId?: string | null; to: string; template: string; data: any }) {
  const tpl = T[p.template];
  if (!tpl) {
    log.error('notify_unknown_template', { template: p.template, to: p.to, orgId: p.orgId ?? null });
    throw new PermanentJobError('NOTIFY_UNKNOWN_TEMPLATE', `template inconnu: ${p.template}`);
  }
  const { subject, text } = tpl(p.data);
  let brand = { name: 'SangoCertChain', color: '#4A0E78', logoUrl: `${config.publicBaseUrl}/logo.jpeg` };
  if (p.orgId) {
    const org = await sys(async (c) => (await c.query(
      `SELECT COALESCE(trade_name, legal_name) AS name, brand_color, logo_url FROM organizations WHERE id=$1`, [p.orgId])).rows[0]);
    if (org) brand = { name: org.name || brand.name, color: org.brand_color || brand.color, logoUrl: org.logo_url || brand.logoUrl };
  }
  const safeData = { ...p.data }; delete safeData.token;
  const id = (await sys((c) => c.query(
    `INSERT INTO notifications(organization_id, recipient_email, notification_type, payload) VALUES ($1,$2,$3,$4) RETURNING id`,
    [p.orgId ?? null, p.to, p.template, JSON.stringify(safeData)]))).rows[0].id;

  if (!config.smtp.host) {
    log.warn('notify_smtp_absent', { id, template: p.template, to: p.to });
    await sys((c) => c.query(`UPDATE notifications SET status='SKIPPED', last_error='SMTP non configuré' WHERE id=$1`, [id]));
    return;
  }
  try {
    await sendMail({ to: p.to, subject, text, html: emailHtml(subject, text, brand) });
    await sys((c) => c.query(`UPDATE notifications SET status='SENT', sent_at=now(), attempt_count=attempt_count+1 WHERE id=$1`, [id]));
    log.info('notify_sent', { id, template: p.template, to: p.to });
  } catch (e: any) {
    log.error('notify_failed', { id, template: p.template, to: p.to, err: String(e?.message ?? e).slice(0, 200) });
    await sys((c) => c.query(`UPDATE notifications SET status='FAILED', attempt_count=attempt_count+1, last_error=$2 WHERE id=$1`, [id, String(e.message).slice(0, 200)]));
    throw e;
  }
}
