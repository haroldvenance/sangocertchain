import pg from 'pg';
import { readdirSync, readFileSync } from 'node:fs';
import { config } from './config.js';

const dir = new URL('./migrations/', import.meta.url);
const c = new pg.Client({ connectionString: config.databaseAdminUrl });
await c.connect();

try {
  if (config.appDbPassword) {
    // Mot de passe applicatif : set_config(transaction-local) + format('%L').
    // Seule voie canonique pour un paramètre en DDL PostgreSQL — zéro concaténation
    // client-side, zéro risque d'injection (standard_conforming_strings géré par le serveur).
    await c.query('BEGIN');
    try {
      await c.query(`SELECT set_config('app.sango_pw', $1, true)`, [config.appDbPassword]);
      await c.query(`
        DO $$
        DECLARE app_pw text := current_setting('app.sango_pw');
        BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sango_app') THEN
            EXECUTE format('CREATE ROLE sango_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS', app_pw);
          ELSE
            EXECUTE format('ALTER ROLE sango_app WITH LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS', app_pw);
          END IF;
        END $$;
      `);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
    const db = (await c.query('SELECT current_database() AS d')).rows[0].d;
    await c.query(`GRANT CONNECT ON DATABASE ${pg.escapeIdentifier(db)} TO sango_app`);
  }

  await c.query(`CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const applied = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (applied.has(f)) continue;
    console.log('→ migration', f);
    await c.query('BEGIN');
    try {
      await c.query(readFileSync(new URL(f, dir), 'utf8'));
      await c.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK');
      throw e;
    }
  }
  console.log('Migrations à jour.');
} finally {
  await c.end();
}