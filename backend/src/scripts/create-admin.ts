// Usage : npm run create-admin -- email@domaine.com 'MotDePasse12!' Prénom Nom [--force]
import { sys, pool } from '../db.js';
import { hashPassword, passwordPolicyError } from '../crypto.js';
import { audit } from '../audit.js';
import { config } from '../config.js';

const argv = process.argv.slice(2);
const force = argv.includes('--force');
const positional = argv.filter((a) => a !== '--force');
const [email, password, first = 'Admin', last = 'SANGOTECH'] = positional;

if (!email || !password) {
  console.error('Usage : create-admin <email> <mot-de-passe> [prénom] [nom] [--force]');
  process.exit(1);
}
const err = passwordPolicyError(password);
if (err) { console.error(err); process.exit(1); }

if (config.env === 'production' && !force) {
  console.error('REFUS : NODE_ENV=production sans --force explicite.');
  console.error('Un compte administrateur plateforme peut valider/suspendre des organismes et ajuster des crédits.');
  console.error('Relance avec --force si c\'est intentionnel.');
  process.exit(1);
}
if (config.env === 'production') {
  console.warn('⚠ [PRODUCTION] Création d\'un administrateur plateforme avec --force.');
}

async function main() {
  const result = await sys(async (c) => {
    const existing = (await c.query(
      `SELECT id, is_platform_admin, status FROM users WHERE email=$1`, [email])).rows[0];
    if (existing) {
      if (!force) {
        console.error(`REFUS : utilisateur existant avec cet e-mail (id ${existing.id}, admin=${existing.is_platform_admin}, status=${existing.status}).`);
        console.error('Relance avec --force pour promouvoir. Le mot de passe NE sera PAS modifié.');
        process.exit(1);
      }
      await c.query(`UPDATE users SET is_platform_admin=true, status='ACTIVE' WHERE id=$1`, [existing.id]);
      return { id: existing.id as string, promoted: true };
    }
    const r = await c.query(
      `INSERT INTO users(email, password_hash, first_name, last_name, is_platform_admin)
       VALUES ($1,$2,$3,$4,true) RETURNING id`,
      [email, await hashPassword(password), first, last]);
    return { id: r.rows[0].id as string, promoted: false };
  });

  await sys((c) => audit(c, {
    action: 'admin.platform_created',
    resourceType: 'user',
    resourceId: result.id,
    metadata: { email, promoted: result.promoted, source: 'cli', force },
  }));

  console.log(
    `${result.promoted ? 'Administrateur existant promu' : 'Administrateur plateforme prêt'} : ${email} ${result.id} — le MFA sera exigé à la première connexion.`
  );
}

try { await main(); } finally { await pool.end(); }