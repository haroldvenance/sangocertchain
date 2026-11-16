import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { sys } from '../db.js';
import { log } from '../logger.js';
import { PermanentJobError } from '../errors.js';

const T: Record<string, (d: any) => { subject: string; text: string }> = {
  certificate_issued: (d) => ({ subject: `Votre certificat « ${d.title} » a été émis`,
    text: `Bonjour,\n\n${d.org} a émis le certificat « ${d.title} » à votre intention.\nRéférence publique : ${d.publicId}\nVérification : ${config.publicBaseUrl}/verify/${d.publicId}\n\nSangoCertChain` }),
  certificate_revoked: (d) => ({ subject: `Certificat ${d.publicId} révoqué`, text: `Le certificat ${d.publicId} a été révoqué par ${d.org}.\nMotif : ${d.reason}` }),
  org_validated: (d) => ({ subject: 'Votre organisme est validé', text: `Bonjour,\n\n${d.org} est validé. Vous pouvez désormais émettre des certificats : ${config.publicBaseUrl}/app\n\nSangoCertChain` }),
  org_rejected: (d) => ({ subject: 'Votre demande d’organisme n’a pas été retenue', text: `Bonjour,\n\nLa demande de ${d.org} n’a pas été validée.\nMotif : ${d.reason}\n\nSangoCertChain` }),
  invitation: (d) => ({ subject: `Invitation à rejoindre ${d.org} sur SangoCertChain`, text: `Bonjour,\n\nVous êtes invité(e) à rejoindre ${d.org}.\nActivez votre accès : ${config.publicBaseUrl}/invitation/${d.token}\nCe lien expire dans 7 jours.\n\nSangoCertChain` }),
  password_reset: (d) => ({ subject: 'Réinitialisation de mot de passe', text: `Pour choisir un nouveau mot de passe : ${config.publicBaseUrl}/reset/${d.token}\nCe lien expire dans 1 heure. Si vous n’êtes pas à l’origine de cette demande, ignorez ce message.` }),
  portal_link: (d) => ({ subject: `Accès à vos certificats — ${d.org}`, text: `Bonjour,\n\nConsultez vos certificats : ${config.publicBaseUrl}/mes-certificats/${d.token}\nLien valable jusqu’au ${d.expires}.` }),
  anchor_failed: (d) => ({ subject: `[SangoCertChain] Ancrage en échec — ${d.publicId}`, text: `L’ancrage de ${d.publicId} a échoué après plusieurs tentatives (${d.code}). Intervention requise.` }),
};
export const TEMPLATE_NAMES = Object.keys(T);
export const isKnownTemplate = (name: string): name is keyof typeof T => name in T;

let transport: nodemailer.Transporter | undefined;
export async function sendMail(m: { to: string; subject: string; text: string }) {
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
    await sendMail({ to: p.to, subject, text });
    await sys((c) => c.query(`UPDATE notifications SET status='SENT', sent_at=now(), attempt_count=attempt_count+1 WHERE id=$1`, [id]));
    log.info('notify_sent', { id, template: p.template, to: p.to });
  } catch (e: any) {
    log.error('notify_failed', { id, template: p.template, to: p.to, err: String(e?.message ?? e).slice(0, 200) });
    await sys((c) => c.query(`UPDATE notifications SET status='FAILED', attempt_count=attempt_count+1, last_error=$2 WHERE id=$1`, [id, String(e.message).slice(0, 200)]));
    throw e;
  }
}