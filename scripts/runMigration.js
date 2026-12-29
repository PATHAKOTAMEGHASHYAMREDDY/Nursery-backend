/**
 * Run database migrations in order.
 *
 * - New database: runs every file.
 * - Existing database: files whose changes are already there are only marked as
 *   done. Files that would delete data are never run on an existing database.
 *
 * Safe to run again. Finished files are remembered in `schema_migrations`.
 *
 * Usage: npm run migrate          (apply)
 *        npm run migrate -- --dry (only show what would happen)
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import pkg from 'pg';
const { Client } = pkg;
import dotenv from 'dotenv';

dotenv.config({ path: resolve(process.cwd(), '.env.local') });
dotenv.config();

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dryRun = process.argv.includes('--dry');

const hasTable = (table) => `SELECT to_regclass('public.${table}') IS NOT NULL AS done`;
const hasColumn = (table, column) =>
  `SELECT EXISTS (
     SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = '${table}' AND column_name = '${column}'
   ) AS done`;

// `done` is how we see that an existing database already has the change.
// `newDatabaseOnly` files delete tables, so they never run on an existing database.
// 009 (test users) is left out: it is broken and only meant for development.
const MIGRATIONS = [
  { file: 'supabase/migrations/001_initial_schema.sql', done: hasTable('profiles') },
  { file: 'supabase/migrations/002_add_product_image_to_order_items.sql', done: hasColumn('order_items', 'product_image_url') },
  { file: 'supabase/migrations/003_update_order_status_flow.sql', done: hasColumn('orders', 'expected_delivery_date') },
  { file: 'migrations/010_drop_shipping_rates.sql', newDatabaseOnly: true },
  { file: 'migrations/011_create_vendor_notifications_simple.sql', done: hasTable('vendor_notifications') },
  { file: 'migrations/012_create_shipping_rates_system.sql', done: hasTable('shipping_zones') },
  { file: 'migrations/013_create_banners_table.sql', newDatabaseOnly: true },
  { file: 'migrations/014_drop_unused_tables.sql', newDatabaseOnly: true },
  { file: 'migrations/015_create_cart_tables.sql', done: hasTable('cart_items') },
  { file: 'migrations/016_create_wishlist_tables.sql', done: hasTable('wishlist_items') },
  { file: 'migrations/017_add_vendor_id_to_products.sql', done: hasColumn('products', 'vendor_id') },
  { file: 'migrations/018_complete_missing_tables.sql' },
  { file: 'migrations/019_create_vendor_profile.sql', done: hasTable('vendor_profile') },
];

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;

async function runMigrations() {
  if (!connectionString) {
    console.error('❌ DATABASE_URL is not set');
    process.exitCode = 1;
    return;
  }

  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  const client = new Client({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: false },
  });

  try {
    await client.connect();
    console.log(`✅ Connected${dryRun ? ' (dry run, nothing will be changed)' : ''}`);

    const existing = (await client.query(hasTable('profiles'))).rows[0].done;
    const tracked = (await client.query(hasTable('schema_migrations'))).rows[0].done;
    if (!tracked && !dryRun) {
      await client.query(`
        CREATE TABLE schema_migrations (
          filename TEXT PRIMARY KEY,
          applied_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        )
      `);
    }
    const finished = new Set(
      tracked ? (await client.query('SELECT filename FROM schema_migrations')).rows.map((row) => row.filename) : []
    );

    // A database made before this script kept a list of finished files: mark what is
    // already there in ONE transaction, before anything runs. This way a stopped run
    // can never reach the files that delete tables.
    if (existing && finished.size === 0) {
      const alreadyThere = [];
      for (const { file, done, newDatabaseOnly } of MIGRATIONS) {
        if (newDatabaseOnly || (done && (await client.query(done)).rows[0].done)) alreadyThere.push(file);
      }
      if (!dryRun) {
        await client.query(
          'INSERT INTO schema_migrations (filename) SELECT unnest($1::text[])',
          [alreadyThere]
        );
      }
      alreadyThere.forEach((file) => finished.add(file));
    }

    for (const { file } of MIGRATIONS) {
      if (finished.has(file)) {
        console.log(`   done     ${file}`);
        continue;
      }
      console.log(`🚀 running  ${file}`);
      if (dryRun) continue;

      await client.query('BEGIN');
      try {
        await client.query(readFileSync(resolve(root, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`${file}: ${error.message}`);
      }
    }

    console.log(dryRun ? '\nDry run finished.' : '\n✅ Database is up to date.');
    if (!existing && !dryRun) {
      console.log('\nNext steps:');
      console.log('1. Sample data (optional): npm run seed');
      console.log('2. Vendor account: npm run create-vendor');
    }
  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => {});
  }
}

runMigrations();
