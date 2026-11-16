import solc from 'solc';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const src = readFileSync(new URL('../src/CertificateRegistry.sol', import.meta.url), 'utf8');
const input = { language: 'Solidity', sources: { 'CertificateRegistry.sol': { content: src } },
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'paris', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } };
const out = JSON.parse(solc.compile(JSON.stringify(input)));
const errs = (out.errors ?? []).filter((e) => e.severity === 'error');
for (const e of out.errors ?? []) console.log(e.formattedMessage);
if (errs.length) process.exit(1);
const c = out.contracts['CertificateRegistry.sol'].CertificateRegistry;
mkdirSync(new URL('../artifacts/', import.meta.url), { recursive: true });
const artifact = { contractName: 'CertificateRegistry', abi: c.abi, bytecode: '0x' + c.evm.bytecode.object };
writeFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), JSON.stringify(artifact, null, 2));
mkdirSync(new URL('../../backend/src/abi/', import.meta.url), { recursive: true });
writeFileSync(new URL('../../backend/src/abi/CertificateRegistry.json', import.meta.url), JSON.stringify({ abi: c.abi }, null, 2));
console.log('OK — bytecode', artifact.bytecode.length / 2 - 1, 'octets');
