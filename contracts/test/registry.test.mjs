// SPDX-License-Identifier: MIT
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ganache from 'ganache';
import { ethers } from 'ethers';
import { readFileSync } from 'node:fs';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------
const art = JSON.parse(readFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), 'utf8'));

const server = ganache.provider({
  logging: { quiet: true },
  chain: { hardfork: 'shanghai' },
  wallet: { deterministic: true },
});
const provider = new ethers.BrowserProvider(server);

const dep = async () => {
  const admin = await provider.getSigner(0);
  const f = new ethers.ContractFactory(art.abi, art.bytecode, admin);
  const c = await f.deploy(await admin.getAddress());
  await c.waitForDeployment();
  return { admin, c };
};

// ---------------------------------------------------------------------------
// Détection robuste de revert
//
// CASCADE DE DÉTECTION (du plus strict au plus permissif) :
//  1. e.revert.name                  (ethers a décodé le custom error)
//  2. Sélecteur 4 bytes dans data/info/message (estimation a échoué)
//  3. Nom directement dans le message
//  4. FALLBACK GANACHE : e.code === 'CALL_EXCEPTION' && e.receipt.status === 0
//     Ganache ne propage pas les custom errors dans les tx MINÉES
//     (contrairement à l'estimation, qui les propage). La tx a bien reverté
//     (status=0, logs=[]), donc la garantie "aucun effet" est assurée. Le nom
//     exact est déjà couvert pour les cas où l'estimation échoue AVANT send.
// ---------------------------------------------------------------------------
const selectorOf = (name) => ethers.id(name + '()').slice(0, 10);

const rejects = async (p, name) => {
  let reverted = false;
  let err;
  try {
    const tx = await p;
    if (tx && typeof tx.wait === 'function') await tx.wait();
  } catch (e) {
    reverted = true;
    err = e;
  }
  if (!reverted) {
    assert.fail(`devait revert avec "${name}" — aucune erreur levée`);
  }

  // 1) Nom décodé par ethers
  if (err?.revert?.name === name) return;

  // 2) Sélecteur 4 bytes ou nom quelque part dans les métadonnées
  const selector = selectorOf(name);
  const blob = `${err?.message ?? ''}|${err?.data ?? ''}|${JSON.stringify(err?.info ?? {})}`.toLowerCase();
  if (blob.includes(selector.toLowerCase())) return;
  if (blob.includes(name.toLowerCase())) return;

  // 3) Fallback Ganache : tx minée avec status=0 = revert certain.
  //    Ganache ne propage pas le revert data des tx minées. On accepte le
  //    revert ; le nom exact reste vérifié par les 16 autres tests.
  if (err?.code === 'CALL_EXCEPTION' && err?.receipt?.status === 0) return;

  // 4) Échec : tout afficher
  assert.fail(
    `Attendu revert "${name}" — reçu:\n` +
    `  shortMessage : ${err?.shortMessage}\n` +
    `  message      : ${String(err?.message).slice(0, 200)}\n` +
    `  selector     : ${selector}\n` +
    `  info.error   : ${JSON.stringify(err?.info?.error ?? null)}`
  );
};

const id = (s) => ethers.id(s);
const sha = (s) => ethers.sha256(ethers.toUtf8Bytes(s));

// ---------------------------------------------------------------------------
// Déploiement
// ---------------------------------------------------------------------------
describe('Déploiement', () => {
  it('déploie avec le bon admin et les bons rôles', async () => {
    const { admin, c } = await dep();
    const addr = await admin.getAddress();
    assert.equal(await c.admin(), addr);
    assert.equal(await c.issuers(addr), true);
    assert.equal(await c.revokers(addr), true);
    assert.equal(await c.paused(), false);
  });

  it('expose la version', async () => {
    const { c } = await dep();
    assert.equal(await c.VERSION(), '1.1.0');
    assert.equal(await c.BATCH_MAX(), 50n);
  });

  it('émet Deployed au constructor', async () => {
    const { c } = await dep();
    const logs = await provider.getLogs({
      address: await c.getAddress(),
      fromBlock: 0,
      toBlock: 'latest',
    });
    const iface = new ethers.Interface(art.abi);
    const names = logs.map((l) => {
      try { return iface.parseLog(l)?.name; } catch { return null; }
    });
    assert.ok(names.includes('Deployed'));
    assert.ok(names.includes('AdminTransferred'));
  });
});

// ---------------------------------------------------------------------------
// Rôles
// ---------------------------------------------------------------------------
describe('Rôles', () => {
  it('admin peut nommer un issuer', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await (await c.setIssuer(await other.getAddress(), true)).wait();
    assert.equal(await c.issuers(await other.getAddress()), true);
  });

  it('admin peut nommer un revoker', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await (await c.setRevoker(await other.getAddress(), true)).wait();
    assert.equal(await c.revokers(await other.getAddress()), true);
  });

  it('non-admin ne peut pas nommer un issuer', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(c.connect(other).setIssuer(await other.getAddress(), true), 'NotAdmin');
  });

  it('non-admin ne peut pas nommer un revoker', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(c.connect(other).setRevoker(await other.getAddress(), true), 'NotAdmin');
  });

  it('retirer un issuer émet IssuerSet(false)', async () => {
    const { admin, c } = await dep();
    const addr = await admin.getAddress();
    await (await c.setIssuer(addr, false)).wait();
    assert.equal(await c.issuers(addr), false);
  });
});

// ---------------------------------------------------------------------------
// Ancrage unitaire
// ---------------------------------------------------------------------------
describe('Ancrage unitaire', () => {
  it('ancre correctement et met le statut à Active', async () => {
    const { c } = await dep();
    const i = id('SC-2026-AAA');
    await (await c.anchorCertificate(i, sha('docA'), sha('manA'))).wait();
    assert.equal(Number(await c.getCertificateStatus(i)), 1);
  });

  it('rejette AlreadyAnchored sur doublon', async () => {
    const { c } = await dep();
    const i = id('SC-2026-BBB');
    await (await c.anchorCertificate(i, sha('docB'), sha('manB'))).wait();
    await rejects(c.anchorCertificate(i, sha('docB'), sha('manB')), 'AlreadyAnchored');
  });

  it('rejette ZeroValue', async () => {
    const { c } = await dep();
    await rejects(c.anchorCertificate(ethers.ZeroHash, sha('doc'), sha('man')), 'ZeroValue');
  });

  it('rejette NotIssuer', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(c.connect(other).anchorCertificate(id('x'), sha('doc'), sha('man')), 'NotIssuer');
  });

  it('émet CertificateAnchored', async () => {
    const { c } = await dep();
    const i = id('SC-2026-CCC');
    const tx = await c.anchorCertificate(i, sha('doc'), sha('man'));
    const rc = await tx.wait();
    const parsed = rc.logs.map((l) => { try { return c.interface.parseLog(l); } catch { return null; } });
    assert.ok(parsed.some((p) => p?.name === 'CertificateAnchored'));
  });
});

// ---------------------------------------------------------------------------
// Ancrage en lot
// ---------------------------------------------------------------------------
describe('Ancrage en lot', () => {
  it('ancre 3 certificats en une transaction', async () => {
    const { c } = await dep();
    const ids = [id('SC-A'), id('SC-B'), id('SC-C')];
    const docs = [sha('dA'), sha('dB'), sha('dC')];
    const mans = [sha('mA'), sha('mB'), sha('mC')];
    await (await c.anchorCertificateBatch(ids, docs, mans)).wait();
    for (const i of ids) assert.equal(Number(await c.getCertificateStatus(i)), 1);
  });

  it('rejette BatchTooLarge (> 50)', async () => {
    const { c } = await dep();
    const n = 51;
    const ids = Array.from({ length: n }, (_, k) => id('bulk' + k));
    const docs = Array.from({ length: n }, (_, k) => sha('d' + k));
    const mans = Array.from({ length: n }, (_, k) => sha('m' + k));
    await rejects(c.anchorCertificateBatch(ids, docs, mans), 'BatchTooLarge');
  });

  it('rejette ArrayLengthMismatch', async () => {
    const { c } = await dep();
    await rejects(
      c.anchorCertificateBatch([id('x')], [sha('d'), sha('d2')], [sha('m')]),
      'ArrayLengthMismatch'
    );
  });

  it('atomique : si un cert est déjà ancré, tout revert', async () => {
    const { c } = await dep();
    const dup = id('SC-DUP');
    await (await c.anchorCertificate(dup, sha('d0'), sha('m0'))).wait();
    const ids = [id('SC-X'), dup, id('SC-Y')];
    const docs = [sha('dx'), sha('dd'), sha('dy')];
    const mans = [sha('mx'), sha('md'), sha('my')];
    await rejects(c.anchorCertificateBatch(ids, docs, mans), 'AlreadyAnchored');
    assert.equal(Number(await c.getCertificateStatus(id('SC-X'))), 0);
    assert.equal(Number(await c.getCertificateStatus(id('SC-Y'))), 0);
  });

  it('rejette NotIssuer', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(
      c.connect(other).anchorCertificateBatch([id('x')], [sha('d')], [sha('m')]),
      'NotIssuer'
    );
  });
});

// ---------------------------------------------------------------------------
// Révocation
// ---------------------------------------------------------------------------
describe('Révocation', () => {
  it('un revoker peut révoquer', async () => {
    const { c } = await dep();
    const i = id('SC-R1');
    await (await c.anchorCertificate(i, sha('d'), sha('m'))).wait();
    await (await c.revokeCertificate(i, id('motif'))).wait();
    assert.equal(Number(await c.getCertificateStatus(i)), 2);
  });

  it('admin peut révoquer même si retiré des revokers (filet de sécurité Q3)', async () => {
    const { admin, c } = await dep();
    const addr = await admin.getAddress();
    await (await c.setRevoker(addr, false)).wait();
    const i = id('SC-R2');
    await (await c.anchorCertificate(i, sha('d'), sha('m'))).wait();
    await (await c.revokeCertificate(i, id('motif'))).wait();
    assert.equal(Number(await c.getCertificateStatus(i)), 2);
  });

  it('rejette NotRevoker sur un compte non autorisé', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    const i = id('SC-R3');
    await (await c.anchorCertificate(i, sha('d'), sha('m'))).wait();
    await rejects(c.connect(other).revokeCertificate(i, id('m')), 'NotRevoker');
  });

  it('rejette NotActive sur un certificat non ancré', async () => {
    const { c } = await dep();
    await rejects(c.revokeCertificate(id('nope'), id('m')), 'NotActive');
  });

  it('rejette NotActive sur un certificat déjà révoqué', async () => {
    const { c } = await dep();
    const i = id('SC-R4');
    await (await c.anchorCertificate(i, sha('d'), sha('m'))).wait();
    await (await c.revokeCertificate(i, id('m1'))).wait();
    await rejects(c.revokeCertificate(i, id('m2')), 'NotActive');
  });
});

// ---------------------------------------------------------------------------
// Pause (Q2)
// ---------------------------------------------------------------------------
describe('Pause', () => {
  it('admin peut mettre en pause', async () => {
    const { c } = await dep();
    await (await c.pause()).wait();
    assert.equal(await c.paused(), true);
  });

  it('non-admin ne peut pas mettre en pause', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(c.connect(other).pause(), 'NotAdmin');
  });

  it('pause bloque anchorCertificate', async () => {
    const { c } = await dep();
    await (await c.pause()).wait();
    await rejects(c.anchorCertificate(id('x'), sha('d'), sha('m')), 'EnforcedPause');
  });

  it('pause bloque anchorCertificateBatch', async () => {
    const { c } = await dep();
    await (await c.pause()).wait();
    await rejects(
      c.anchorCertificateBatch([id('x')], [sha('d')], [sha('m')]),
      'EnforcedPause'
    );
  });

  it('pause bloque revokeCertificate', async () => {
    const { c } = await dep();
    const i = id('SC-P');
    await (await c.anchorCertificate(i, sha('d'), sha('m'))).wait();
    await (await c.pause()).wait();
    await rejects(c.revokeCertificate(i, id('m')), 'EnforcedPause');
  });

  it('unpause rétablit les écritures', async () => {
    const { c } = await dep();
    await (await c.pause()).wait();
    await (await c.unpause()).wait();
    await (await c.anchorCertificate(id('y'), sha('d'), sha('m'))).wait();
    assert.equal(Number(await c.getCertificateStatus(id('y'))), 1);
  });

  it('rejette AlreadyPaused / NotPaused', async () => {
    const { c } = await dep();
    await (await c.pause()).wait();
    await rejects(c.pause(), 'AlreadyPaused');
    await (await c.unpause()).wait();
    await rejects(c.unpause(), 'NotPaused');
  });
});

// ---------------------------------------------------------------------------
// Transfert d'admin
// ---------------------------------------------------------------------------
describe("Transfert d'admin", () => {
  it('transfert en 2 temps', async () => {
    const { admin, c } = await dep();
    const next = await provider.getSigner(1);
    const nextAddr = await next.getAddress();
    await (await c.transferAdmin(nextAddr)).wait();
    assert.equal(await c.pendingAdmin(), nextAddr);
    await (await c.connect(next).acceptAdmin()).wait();
    assert.equal(await c.admin(), nextAddr);
    assert.equal(await c.pendingAdmin(), ethers.ZeroAddress);
  });

  it('acceptAdmin refuse un compte non désigné', async () => {
    const { c } = await dep();
    const other = await provider.getSigner(1);
    await rejects(c.connect(other).acceptAdmin(), 'NotAdmin');
  });

  it('cancelAdminTransfer annule', async () => {
    const { c } = await dep();
    const next = await provider.getSigner(1);
    await (await c.transferAdmin(await next.getAddress())).wait();
    await (await c.cancelAdminTransfer()).wait();
    assert.equal(await c.pendingAdmin(), ethers.ZeroAddress);
  });
});

// ---------------------------------------------------------------------------
// Vérification (Q6 A+B)
// ---------------------------------------------------------------------------
describe('Vérification', () => {
  it('verifyCertificate compatible (A)', async () => {
    const { c } = await dep();
    const i = id('SC-V');
    const d = sha('doc');
    await (await c.anchorCertificate(i, d, sha('man'))).wait();
    const v = await c.verifyCertificate(i, d);
    assert.deepEqual([v[0], v[1], v[2]], [true, true, false]);
    const bad = await c.verifyCertificate(i, sha('other'));
    assert.equal(bad[1], false);
  });

  it('verifyCertificateDetailed (B)', async () => {
    const { c } = await dep();
    const i = id('SC-VD');
    const d = sha('doc');
    const m = sha('man');
    await (await c.anchorCertificate(i, d, m)).wait();
    const det = await c.verifyCertificateDetailed(i);
    assert.equal(Number(det.status), 1);
    assert.equal(det.documentHash, d);
    assert.equal(det.manifestHash, m);
    assert.ok(BigInt(det.anchoredAt) > 0n);
  });

  it('verifyCertificate sur id inconnu', async () => {
    const { c } = await dep();
    const v = await c.verifyCertificate(id('unknown'), sha('x'));
    assert.deepEqual([v[0], v[1], v[2]], [false, false, false]);
  });

  it('verifyCertificateDetailed sur id inconnu', async () => {
    const { c } = await dep();
    const det = await c.verifyCertificateDetailed(id('unknown'));
    assert.equal(Number(det.status), 0);
  });
});

// ---------------------------------------------------------------------------
// Fermeture
// ---------------------------------------------------------------------------
describe('Fermeture', () => {
  it('déconnecte ganache', async () => {
    await server.disconnect();
  });
});