/**
 * Run database migration on Neon PostgreSQL
 */

import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import pkg from 'pg';
const { Client } = pkg;
import dotenv from 'dotenv';

// Load environment variables
dotenv.config({ path: resolve(process.cwd(), '.env.local') });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

async function runMigration() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
  });

  try {
    console.log('📡 Connecting to Neon PostgreSQL...');
    await client.connect();
    console.log('✅ Connected!');

    console.log('\n📂 Reading migration file...');
    const migrationPath = resolve(__dirname, '../supabase/migrations/001_initial_schema.sql');
    const sql = readFileSync(migrationPath, 'utf8');

    console.log('\n🚀 Running migration...');
    await client.query(sql);

    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                                                                ║');
    console.log('║           ✅ DATABASE MIGRATION SUCCESSFUL                    ║');
    console.log('║                                                                ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    console.log('Database tables created:');
    console.log('  ✅ profiles');
    console.log('  ✅ addresses');
    console.log('  ✅ categories');
    console.log('  ✅ products');
    console.log('  ✅ product_images');
    console.log('  ✅ reviews');
    console.log('  ✅ coupons');
    console.log('  ✅ orders');
    console.log('  ✅ order_items');
    console.log('  ✅ order_status_history');
    console.log('  ✅ payments');
    console.log('  ✅ shipping_rates');
    console.log('  ✅ banners');
    console.log('  ✅ shop_settings');
    console.log('  ✅ contact_messages');
    console.log('  ✅ stock_movements');

    console.log('\nNext steps:');
    console.log('1. Run seed data: node scripts/runSeed.js');
    console.log('2. Create vendor account: node scripts/createVendor.js\n');

  } catch (error) {
    console.error('\n❌ Migration failed:', error.message);
    if (error.code) {
      console.error('Error code:', error.code);
    }
    process.exit(1);
  } finally {
    await client.end();
  }
}

runMigration();
