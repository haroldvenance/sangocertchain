// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import ganache from 'ganache';
import { ethers } from 'ethers';

const art = JSON.parse(readFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), 'utf8'));
const server = ganache.provider({ logging: { quiet: true }, chain: { hardfork: 'shanghai' }, wallet: { deterministic: true } });
const provider = new ethers.BrowserProvider(server);
const admin = await provider.getSigner(0);
const other = await provider.getSigner(1);
const c = await new ethers.ContractFactory(art.abi, art.bytecode, admin).deploy(await admin.getAddress());
await c.waitForDeployment();

try {
  await c.connect(other).setIssuer(await other.getAddress(), true);
  console.log('❌ Pas d\'erreur — le contrat autorise l\'action');
} catch (e) {
  console.log('=== ERREUR ETHER.V6 ===');
  console.log('code         :', e.code);
  console.log('shortMessage :', e.shortMessage);
  console.log('message      :', e.message);
  console.log('revert       :', e.revert);
  console.log('data         :', e.data);
  console.log('info.error   :', JSON.stringify(e.info?.error, null, 2));
  console.log('sélecteur attendu (NotAdmin):', ethers.id('NotAdmin()').slice(0, 10));
}
await server.disconnect();