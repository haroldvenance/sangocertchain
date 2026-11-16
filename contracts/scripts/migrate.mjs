// SPDX-License-Identifier: MIT
// Gestion opérationnelle du contrat : rôles, transfert d'admin, pause.
//
// Usage :
//   CHAIN_RPC_URL=... CONTRACT_ADDRESS=... ADMIN_PRIVATE_KEY=0x... \
//     npm run migrate -- <action> [--flags]
//
// Actions :
//   status                                Affiche l'état courant (lecture seule)
//   version                               Affiche VERSION
//   grant-issuer    --to 0x...            Autorise un issuer
//   revoke-issuer   --to 0x...            Retire un issuer
//   grant-revoker   --to 0x...            Autorise un revoker
//   revoke-revoker  --to 0x...            Retire un revoker
//   transfer-admin  --to 0x...            Démarre le transfert (2 temps)
//   accept-admin                          Accepte le transfert (signé par le NOUVEAU admin)
//   cancel-admin-transfer                 Annule un transfert en cours
//   pause                                 Met le contrat en pause
//   unpause                               Lève la pause
//
// Flags :
//   --yes                                 Confirme les actions dangereuses
//   --dry-run                             Simule sans envoyer

import { readFileSync } from 'node:fs';
import { ethers } from 'ethers';

const { CHAIN_RPC_URL, CONTRACT_ADDRESS, ADMIN_PRIVATE_KEY, NEW_ADMIN_PRIVATE_KEY } = process.env;

const argv = process.argv.slice(2);
if (argv.length === 0) { usage(); }

const action = argv[0];
const flag = (name) => argv.includes(name);
const value = (name) => {
  const i = argv.indexOf(name);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : undefined;
};
const to = value('--to');
const yes = flag('--yes');
const dryRun = flag('--dry-run');

if (!CHAIN_RPC_URL)    { console.error('CHAIN_RPC_URL requis');    process.exit(1); }
if (!CONTRACT_ADDRESS) { console.error('CONTRACT_ADDRESS requis'); process.exit(1); }

const abi = JSON.parse(readFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), 'utf8')).abi;
const provider = new ethers.JsonRpcProvider(CHAIN_RPC_URL);
const read = new ethers.Contract(CONTRACT_ADDRESS, abi, provider);

// Vérifie que l'adresse cible est valide quand nécessaire
const needTo = () => {
  if (!to) { console.error(`--to requis pour ${action}`); process.exit(1); }
  if (!/^0x[0-9a-fA-F]{40}$/.test(to)) { console.error('--to invalide'); process.exit(1); }
  if (to === ethers.ZeroAddress) { console.error('--to ne peut pas être l\'adresse zéro'); process.exit(1); }
};

// Signer admin
const adminSigner = () => {
  if (!ADMIN_PRIVATE_KEY) { console.error('ADMIN_PRIVATE_KEY requis'); process.exit(1); }
  return new ethers.Wallet(ADMIN_PRIVATE_KEY, provider);
};

// Confirmation pour actions dangereuses
const confirm = (label) => {
  if (yes || dryRun) return;
  console.error(`Action dangereuse : ${label}. Relance avec --yes pour confirmer, ou --dry-run pour simuler.`);
  process.exit(1);
};

const exec = async (label, fn) => {
  if (dryRun) { console.log(`[DRY-RUN] ${label}`); return; }
  console.log(`→ ${label}`);
  const tx = await fn();
  console.log(`  tx : ${tx.hash}`);
  const rc = await tx.wait();
  console.log(`  ✓ confirmé au bloc ${rc.blockNumber}, gas=${rc.gasUsed}`);
};

const fmt = (v) => typeof v === 'bigint' ? v.toString() : String(v);

switch (action) {
  case 'version': {
    console.log(`VERSION : ${await read.VERSION()}`);
    break;
  }

  case 'status': {
    const [admin, pendingAdmin, paused] = await Promise.all([
      read.admin(), read.pendingAdmin(), read.paused(),
    ]);
    console.log(JSON.stringify({
      contract: CONTRACT_ADDRESS,
      version: await read.VERSION(),
      admin,
      pendingAdmin,
      paused,
      network: (await provider.getNetwork()).chainId.toString(),
    }, null, 2));
    break;
  }

  case 'grant-issuer': {
    needTo();
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    await exec(`grant-issuer ${to}`, () => c.setIssuer(to, true));
    break;
  }

  case 'revoke-issuer': {
    needTo();
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    confirm(`retirer issuer ${to}`);
    await exec(`revoke-issuer ${to}`, () => c.setIssuer(to, false));
    break;
  }

  case 'grant-revoker': {
    needTo();
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    await exec(`grant-revoker ${to}`, () => c.setRevoker(to, true));
    break;
  }

  case 'revoke-revoker': {
    needTo();
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    confirm(`retirer revoker ${to}`);
    await exec(`revoke-revoker ${to}`, () => c.setRevoker(to, false));
    break;
  }

  case 'transfer-admin': {
    needTo();
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    confirm(`démarrer le transfert d'admin vers ${to} (le nouveau devra appeler accept-admin)`);
    await exec(`transfer-admin ${to}`, () => c.transferAdmin(to));
    console.log('  Étape suivante : le NOUVEAU admin doit exécuter `npm run migrate -- accept-admin`');
    break;
  }

  case 'accept-admin': {
    if (!NEW_ADMIN_PRIVATE_KEY) { console.error('NEW_ADMIN_PRIVATE_KEY requis (le nouveau admin signe)'); process.exit(1); }
    const w = new ethers.Wallet(NEW_ADMIN_PRIVATE_KEY, provider);
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    const currentPending = await read.pendingAdmin();
    if (currentPending.toLowerCase() !== w.address.toLowerCase()) {
      console.error(`Le pendingAdmin (${currentPending}) ne correspond pas au signer (${w.address})`);
      process.exit(1);
    }
    await exec(`accept-admin depuis ${w.address}`, () => c.acceptAdmin());
    break;
  }

  case 'cancel-admin-transfer': {
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    const currentPending = await read.pendingAdmin();
    if (currentPending === ethers.ZeroAddress) {
      console.error('Aucun transfert en cours à annuler');
      process.exit(1);
    }
    await exec(`cancel-admin-transfer (annule ${currentPending})`, () => c.cancelAdminTransfer());
    break;
  }

  case 'pause': {
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    if (await read.paused()) { console.log('Déjà en pause'); process.exit(0); }
    confirm('MISE EN PAUSE — bloque anchorCertificate, batch et revoke');
    await exec('pause', () => c.pause());
    break;
  }

  case 'unpause': {
    const w = adminSigner();
    const c = new ethers.Contract(CONTRACT_ADDRESS, abi, w);
    if (!(await read.paused())) { console.log('Pas en pause'); process.exit(0); }
    await exec('unpause', () => c.unpause());
    break;
  }

  default:
    console.error(`Action inconnue : ${action}`);
    usage();
}

function usage() {
  console.error(`Usage : npm run migrate -- <action> [--flags]

Actions :
  status                                Affiche l'état courant
  version                               Affiche VERSION
  grant-issuer    --to 0x...            Autorise un issuer
  revoke-issuer   --to 0x...            Retire un issuer
  grant-revoker   --to 0x...            Autorise un revoker
  revoke-revoker  --to 0x...            Retire un revoker
  transfer-admin  --to 0x...            Démarre le transfert (2 temps)
  accept-admin                          Accepte le transfert (signé par le nouveau)
  cancel-admin-transfer                 Annule un transfert en cours
  pause                                 Met en pause
  unpause                               Lève la pause

Flags :
  --yes                                 Confirme les actions dangereuses
  --dry-run                             Simule sans envoyer

Variables :
  CHAIN_RPC_URL, CONTRACT_ADDRESS       requis
  ADMIN_PRIVATE_KEY                     requis pour les actions admin
  NEW_ADMIN_PRIVATE_KEY                 requis uniquement pour accept-admin`);
  process.exit(1);
}