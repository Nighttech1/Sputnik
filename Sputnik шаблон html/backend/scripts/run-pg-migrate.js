#!/usr/bin/env node
try {
  require('dotenv').config();
} catch (_) {}

const path = require('path');
const { runMigrations } = require('../pg-migration-service');
const { closePool } = require('../postgres-pool');

const sqlitePath =
  process.env.SPUTNIK_DB_PATH || path.join(__dirname, '..', 'sputnik_data.db');

runMigrations({ sqlitePath })
  .then(async (result) => {
    console.log(JSON.stringify(result, null, 2));
    await closePool();
    process.exit(result.ok ? 0 : 1);
  })
  .catch(async (err) => {
    console.error(err);
    await closePool();
    process.exit(1);
  });
