'use strict';
/**
 * Create (or with --force, drop and recreate) all PostgreSQL tables, constraints
 * and indexes from the Sequelize models.
 *
 *   npm run db:sync            create missing tables
 *   node scripts/sync.js --force   DROP everything and recreate (development only)
 */
const { Client } = require('pg');
const env = require('../src/config/env');
const { sequelize } = require('../src/models');

/** Create the database itself if it does not exist yet (local development convenience). */
async function ensureDatabase() {
  if (env.db.url) return; // hosted databases are provisioned by the platform
  const client = new Client({ host: env.db.host, port: env.db.port, user: env.db.user, password: env.db.password, database: 'postgres' });
  await client.connect();
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [env.db.database]);
  if (!rowCount) {
    await client.query(`CREATE DATABASE "${env.db.database.replace(/"/g, '')}"`);
    console.log(`Created database ${env.db.database}`);
  }
  await client.end();
}

(async () => {
  const force = process.argv.includes('--force');
  if (force && env.isProd) {
    console.error('Refusing to --force sync in production');
    process.exit(1);
  }
  await ensureDatabase();
  await sequelize.authenticate();
  await sequelize.sync({ force });
  console.log(`Schema ${force ? 'recreated' : 'synchronised'} on ${sequelize.getDatabaseName()}`);
  await sequelize.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
