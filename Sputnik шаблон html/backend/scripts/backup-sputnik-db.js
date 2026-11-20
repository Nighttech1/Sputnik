#!/usr/bin/env node
/**
 * Backup sputnik_data.db before DDL/migration (safe-db-migrations).
 * Usage: node scripts/backup-sputnik-db.js [path-to-db]
 */
const path = require('path');
const { backupSqliteDb } = require('../pg-migration-service');

const sqlitePath =
  process.argv[2] ||
  process.env.SPUTNIK_DB_PATH ||
  path.join(__dirname, '..', 'sputnik_data.db');

const result = backupSqliteDb(sqlitePath);
console.log(JSON.stringify({ sqlitePath, ...result }, null, 2));
process.exit(result.backedUp || result.reason === 'file_not_found' ? 0 : 1);
