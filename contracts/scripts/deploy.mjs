// Déploie le contrat. Variables : CHAIN_RPC_URL, DEPLOYER_PRIVATE_KEY, [CONTRACT_ADMIN], [ANCHOR_ADDRESS]
import { ethers } from 'ethers';
import { readFileSync } from 'node:fs';
const { CHAIN_RPC_URL, DEPLOYER_PRIVATE_KEY, CONTRACT_ADMIN, ANCHOR_ADDRESS } = process.env;
if (!CHAIN_RPC_URL || !DEPLOYER_PRIVATE_KEY) { console.error('CHAIN_RPC_URL et DEPLOYER_PRIVATE_KEY requis'); process.exit(1); }
const art = JSON.parse(readFileSync(new URL('../artifacts/CertificateRegistry.json', import.meta.url), 'utf8'));
const provider = new ethers.JsonRpcProvider(CHAIN_RPC_URL);
const wallet = new ethers.Wallet(DEPLOYER_PRIVATE_KEY, provider);
const net = await provider.getNetwork();
console.log('Réseau chainId =', net.chainId.toString(), '| déployeur =', wallet.address);
const f = new ethers.ContractFactory(art.abi, art.bytecode, wallet);
const c = await f.deploy(CONTRACT_ADMIN || wallet.address);
await c.waitForDeployment();
const address = await c.getAddress();
if (ANCHOR_ADDRESS && ANCHOR_ADDRESS.toLowerCase() !== wallet.address.toLowerCase()) {
  await (await c.setIssuer(ANCHOR_ADDRESS, true)).wait();
  await (await c.setRevoker(ANCHOR_ADDRESS, true)).wait();
  console.log('Compte d’ancrage autorisé :', ANCHOR_ADDRESS);
}
console.log('CONTRACT_ADDRESS=' + address);
console.log('CHAIN_ID=' + net.chainId.toString());
