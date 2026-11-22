'use strict';
/**
 * Container entry point (used by the Dockerfile).
 *
 * Hosted free tiers (Render) give no shell, so the schema cannot be created by
 * hand. On every start this:
 *   1. creates any missing tables/indexes (non-destructive; never drops data)
 *      - skip with DB_SYNC_ON_START=false
 *   2. seeds demo data, but only when SEED_IF_EMPTY=true AND the database has
 *      no roles yet (i.e. the very first boot)
 *   3. starts the API
 */
const { execFileSync } = require('child_process');
const path = require('path');

const run = (script) => execFileSync(process.execPath, [path.join(__dirname, script)], { stdio: 'inherit', env: process.env });

if (process.env.DB_SYNC_ON_START !== 'false') run('sync.js');
if (process.env.SEED_IF_EMPTY === 'true') run('seed-if-empty.js');

require('../src/server');
