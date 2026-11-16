import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('dist/migrations', { recursive: true });
cpSync('src/migrations', 'dist/migrations', { recursive: true });
cpSync('src/abi', 'dist/abi', { recursive: true });
