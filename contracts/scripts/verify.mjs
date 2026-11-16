// SPDX-License-Identifier: MIT
// Vérifie le contrat sur Etherscan (API V2 unifiée multi-chain).
//
// Usage :
//   CHAIN_RPC_URL=... CONTRACT_ADDRESS=0x... CONTRACT_ADMIN=0x... \
//     ETHERSCAN_API_KEY=... npm run verify
//
// CONTRACT_ADMIN = adresse passée au constructor `initialAdmin`. Si absent,
// le script utilise `await contract.admin()` (correct si l'admin n'a pas encore
// été transféré). Passer explicitement CONTRACT_ADMIN si l'admin a changé.

import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { ethers } from 'ethers';
import solc from 'solc';

const { ETHERSCAN_API_KEY, CHAIN_RPC_URL, CONTRACT_ADDRESS, CONTRACT_ADMIN } = process.env;

if (!ETHERSCAN_API_KEY) { console.error('ETHERSCAN_API_KEY requis'); process.exit(1); }
if (!CHAIN_RPC_URL)     { console.error('CHAIN_RPC_URL requis');     process.exit(1); }
if (!CONTRACT_ADDRESS)  { console.error('CONTRACT_ADDRESS requis');  process.exit(1); }
if (!/^0x[0-9a-fA-F]{40}$/.test(CONTRACT_ADDRESS)) {
  console.error('CONTRACT_ADDRESS invalide (40 hex attendus)'); process.exit(1);
}

// Chain ID supportés par Etherscan (V2). Amoy = 80002, Sepolia = 11155111, etc.
const SUPPORTED = {
  1: 'Ethereum mainnet',
  11155111: 'Sepolia',
  137: 'Polygon',
  80002: 'Polygon Amoy',
  42161: 'Arbitrum One',
  421614: 'Arbitrum Sepolia',
  10: 'Optimism',
  11155420: 'Optimism Sepolia',
  8453: 'Base',
  84532: 'Base Sepolia',
};

const API = 'https://api.etherscan.io/v2/api';

const provider = new ethers.JsonRpcProvider(CHAIN_RPC_URL);
const net = await provider.getNetwork();
const chainId = Number(net.chainId);

if (!SUPPORTED[chainId]) {
  console.error(`Chain ID ${chainId} non supporté par Etherscan. Supportés : ${Object.keys(SUPPORTED).join(', ')}`);
  process.exit(1);
}

console.log(`Réseau  : ${SUPPORTED[chainId]} (chainId=${chainId})`);
console.log(`Contrat : ${CONTRACT_ADDRESS}`);

// Récupère l'admin courant pour le constructor arg
const abi = JSON.parse(readFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), 'utf8')).abi;
const contract = new ethers.Contract(CONTRACT_ADDRESS, abi, provider);
let constructorAdmin = CONTRACT_ADMIN;
if (!constructorAdmin) {
  constructorAdmin = await contract.admin();
  console.log(`CONTRACT_ADMIN non fourni → utilisation de admin() = ${constructorAdmin}`);
} else {
  console.log(`Constructor admin    : ${constructorAdmin}`);
}

// Source Solidity
const source = readFileSync(new URL('../src/CertificateRegistry.sol', import.meta.url), 'utf8');

// Version exacte du compilateur (celle qui a produit l'artefact)
const solcVersion = solc.version().replace(/\.Emscripten.*$/, '');
const compilerVersion = solcVersion.startsWith('v') ? solcVersion : `v${solcVersion}`;

// Constructor args (ABI-encode, sans 0x)
const constructorArgs = ethers.AbiCoder.defaultAbiCoder()
  .encode(['address'], [constructorAdmin])
  .slice(2);

// Soumission
console.log('Envoi de la vérification à Etherscan...');
const body = new URLSearchParams({
  apikey: ETHERSCAN_API_KEY,
  module: 'contract',
  action: 'verifysourcecode',
  chainid: String(chainId),
  contractaddress: CONTRACT_ADDRESS,
  sourceCode: source,
  codeformat: 'solidity-single-file',
  contractname: 'src/CertificateRegistry.sol:CertificateRegistry',
  compilerversion: compilerVersion,
  optimizationUsed: '1',
  runs: '200',
  // NOTE : Etherscan API a conservé la typo historique "constructorArguements"
  constructorArguements: constructorArgs,
  evmversion: 'paris',
  licenseType: '3', // 3 = MIT License
});

const res = await fetch(`${API}?chainid=${chainId}`, {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: body.toString(),
});
const json = await res.json();

if (json.status !== '1') {
  console.error('Échec de la soumission :');
  console.error('  message :', json.message);
  console.error('  result  :', json.result);
  process.exit(1);
}

const guid = json.result;
console.log(`GUID : ${guid}`);
console.log('Attente du résultat (polling toutes les 5s, max 5 min)...');

// Polling
const maxAttempts = 60;
for (let i = 1; i <= maxAttempts; i++) {
  await sleep(5000);
  const checkRes = await fetch(
    `${API}?chainid=${chainId}&module=contract&action=checkverifystatus&guid=${guid}&apikey=${ETHERSCAN_API_KEY}`
  );
  const check = await checkRes.json();
  if (check.result === 'Pending in queue') { console.log(`  ${i}/${maxAttempts} : Pending`); continue; }
  if (check.result === 'Already Verified') { console.log('✓ Contrat déjà vérifié'); process.exit(0); }
  if (check.status === '1' && /Pass/.test(check.result)) {
    console.log('✓ Vérification réussie');
    const explorer = {
      1: "https://etherscan.io",
      11155111: "https://sepolia.etherscan.io",
      137: "https://polygonscan.com",
      80002: "https://amoy.polygonscan.com",
      42161: "https://arbiscan.io",
      421614: "https://sepolia.arbiscan.io",
      10: "https://optimistic.etherscan.io",
      11155420: "https://sepolia-optimism.etherscan.io",
      8453: "https://basescan.org",
      84532: "https://sepolia.basescan.org",
    }[chainId] ?? "explorer";
    console.log(`  ${explorer}/address/${CONTRACT_ADDRESS}#code`);
    process.exit(0);
  }
  console.error('✗ Échec de la vérification :');
  console.error('  result :', check.result);
  process.exit(1);
}
console.error('Timeout — la vérification est peut-être toujours en file. Relance avec le même GUID.');
process.exit(1);