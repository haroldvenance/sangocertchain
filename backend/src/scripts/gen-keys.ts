// Génère les secrets cryptographiques de la plateforme. À exécuter UNE fois, puis stocker dans un coffre de secrets.
//   docker compose run --rm api node dist/scripts/gen-keys.js [--force]
//
// Refuse d'écraser des clés existantes. Détecte les clés dans :
//   1. process.env (chargé par Docker Compose, ou exporté manuellement) ;
//   2. à défaut, dans .env et ../.env (exécution directe hors Compose).
import crypto from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ethers } from 'ethers';

const force = process.argv.includes('--force');

function detectFromEnv(): { pem: string; anchor: string } {
  return {
    pem: (process.env.MANIFEST_SIGNING_KEY_PEM ?? '').trim(),
    anchor: (process.env.ANCHOR_PRIVATE_KEY ?? '').trim(),
  };
}

function detectFromEnvFile(): { pem: string; anchor: string; path: string } | null {
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '../.env'),
    resolve(process.cwd(), '../../.env'),
  ];
  for (const p of candidates) {
    if (!existsSync(p)) continue;
    const content = readFileSync(p, 'utf8');
    const pemM = content.match(/^MANIFEST_SIGNING_KEY_PEM="([^"]+)"/m);
    const anchorM = content.match(/^ANCHOR_PRIVATE_KEY=(0x[0-9a-fA-F]+)/m);
    if (pemM || anchorM) {
      return { pem: pemM?.[1] ?? '', anchor: anchorM?.[1] ?? '', path: p };
    }
  }
  return null;
}

const fromEnv = detectFromEnv();
let existingPem = fromEnv.pem;
let existingAnchor = fromEnv.anchor;
let source = existingPem || existingAnchor ? 'env' : '';

if (!existingPem && !existingAnchor) {
  const fromFile = detectFromEnvFile();
  if (fromFile) {
    existingPem = fromFile.pem;
    existingAnchor = fromFile.anchor;
    source = `fichier ${fromFile.path}`;
  }
}

if (!force && (existingPem || existingAnchor)) {
  console.error('⚠ REFUS : des clés existent déjà.');
  console.error(`  Source : ${source}`);
  console.error(`  - MANIFEST_SIGNING_KEY_PEM : ${existingPem ? 'présent' : 'absent'}`);
  console.error(`  - ANCHOR_PRIVATE_KEY       : ${existingAnchor ? 'présent' : 'absent'}`);
  if (existingAnchor) {
    try {
      const addr = ethers.computeAddress(existingAnchor);
      console.error(`  Adresse d'ancrage actuelle : ${addr}`);
      console.error('  Si cette adresse a été autorisée dans le contrat et/ou financée, la remplacer invalidera tout ancrage existant.');
    } catch { /* ignore */ }
  }
  console.error('');
  console.error('Relance avec --force si tu veux vraiment régénérer. Les anciennes clés deviendront orphelines.');
  process.exit(1);
}

if (force) console.warn('⚠ --force : génération de nouvelles clés, les anciennes deviendront orphelines.');

const { privateKey } = crypto.generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim().replace(/\n/g, '\\n');
const w = ethers.Wallet.createRandom();
console.log('# --- Signature des manifestes (Ed25519) : à sauvegarder hors ligne, sa perte empêche de signer ---');
console.log(`MANIFEST_SIGNING_KEY_PEM="${pem}"`);
console.log('\n# --- Compte d\'ancrage blockchain : à alimenter en jetons de gas du réseau choisi ---');
console.log(`ANCHOR_PRIVATE_KEY=${w.privateKey}`);
console.log(`# Adresse publique du compte d'ancrage (à autoriser dans le contrat, puis à financer) : ${w.address}`);