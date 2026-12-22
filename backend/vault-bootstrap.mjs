// backend/vault-bootstrap.mjs
import { spawn } from 'node:child_process';

// Port 28200 et chemin KV v1 (sans /data)
const VAULT_ADDR = process.env.VAULT_ADDR || 'http://vault:28200';
const VAULT_TOKEN = process.env.VAULT_TOKEN;
const VAULT_PATH = process.env.VAULT_SECRET_PATH || 'secret/sangocertchain';

const targetScript = process.argv[2];

if (!targetScript) {
  console.error('❌ Usage: node vault-bootstrap.mjs <script.js>');
  process.exit(1);
}

async function bootstrap() {
  if (!VAULT_TOKEN) {
    console.log('⚠️ VAULT_TOKEN non défini. Démarrage sans Vault (fallback .env).');
    return startApp();
  }

  console.log(`🔐 Récupération des secrets depuis Vault (${VAULT_ADDR}/v1/${VAULT_PATH})...`);

  try {
    const res = await fetch(`${VAULT_ADDR}/v1/${VAULT_PATH}`, {
      headers: { 'X-Vault-Token': VAULT_TOKEN }
    });

    if (!res.ok) {
      throw new Error(`Vault a répondu ${res.status} ${res.statusText}`);
    }

    const json = await res.json();
    
    // CORRECTION : Gère à la fois KV v2 (json.data.data) et KV v1 (json.data)
    const secrets = (json.data && json.data.data) ? json.data.data : json.data;

    if (!secrets) {
      throw new Error("Format de réponse Vault inattendu (secrets introuvables)");
    }

    let count = 0;
    for (const [key, value] of Object.entries(secrets)) {
      // Ignorer les métadonnées si elles sont présentes (KV v2)
      if (key === 'metadata') continue;
      
      process.env[key] = String(value);
      count++;
    }

    console.log(`✅ ${count} secrets injectés avec succès depuis Vault.`);
  } catch (err) {
    console.error(`❌ Échec de récupération Vault : ${err.message}`);
    console.error('Arrêt du conteneur pour éviter de démarrer avec une config invalide.');
    process.exit(1);
  }

  startApp();
}

function startApp() {
  console.log(`🚀 Démarrage de l'application : node ${targetScript}`);
  const child = spawn('node', [targetScript, ...process.argv.slice(3)], {
    stdio: 'inherit',
    env: process.env
  });

  child.on('exit', (code) => process.exit(code ?? 0));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
  process.on('SIGINT', () => child.kill('SIGINT'));
}

bootstrap();
