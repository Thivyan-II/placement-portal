'use strict';
/** Runs scripts/seed.js only if the database has never been seeded (no roles exist). */
const { execFileSync } = require('child_process');
const path = require('path');
const { sequelize, Role } = require('../src/models');

(async () => {
  const roles = await Role.count();
  await sequelize.close();
  if (roles > 0) {
    console.log('Database already seeded - skipping seed');
    return;
  }
  console.log('Empty database - seeding demo data');
  execFileSync(process.execPath, [path.join(__dirname, 'seed.js')], { stdio: 'inherit', env: process.env });
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
