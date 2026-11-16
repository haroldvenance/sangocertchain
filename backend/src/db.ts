import pg from 'pg';
import { config } from './config.js';

pg.types.setTypeParser(1082, (v) => v);       // DATE -> 'YYYY-MM-DD' (pas de décalage de fuseau)
pg.types.setTypeParser(20, (v) => Number(v)); // bigint -> number

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: config.db.poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  // Timeouts appliqués côté serveur : aucune requête ne peut dépasser ces limites,
  // même en cas de bug applicatif — protège le pool contre un blocage global.
  options: [
    `-c statement_timeout=${config.db.statementTimeoutMs}`,
    `-c idle_in_transaction_session_timeout=${config.db.idleTxTimeoutMs}`,
    `-c lock_timeout=${config.db.lockTimeoutMs}`,
  ].join(' '),
});
pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error(JSON.stringify({ t: new Date().toISOString(), svc: 'db', m: 'pool_error', err: String(err?.message ?? err) }));
});

export type Q = pg.PoolClient;
export type Ctx = { orgId: string } | { system: true };

/** Toute requête métier passe par ici : le contexte RLS est posé pour la transaction. */
export async function tx<T>(ctx: Ctx, fn: (c: Q) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if ('system' in ctx) await c.query(`SELECT set_config('app.bypass','on',true)`);
    else await c.query(`SELECT set_config('app.org_id',$1,true)`, [ctx.orgId]);
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally { c.release(); }
}
export const sys = <T>(fn: (c: Q) => Promise<T>) => tx({ system: true }, fn);