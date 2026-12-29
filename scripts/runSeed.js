/**
 * Run seed data on Neon PostgreSQL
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

async function runSeed() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || '')
      ? false
      : { rejectUnauthorized: false },
  });

  try {
    console.log('📡 Connecting to Neon PostgreSQL...');
    await client.connect();
    console.log('✅ Connected!');

    console.log('\n📂 Reading seed file...');
    const seedPath = resolve(__dirname, '../supabase/seed.sql');
    const sql = readFileSync(seedPath, 'utf8');

    console.log('\n🌱 Running seed data...');
    await client.query(sql);

    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                                                                ║');
    console.log('║           ✅ DATABASE SEED SUCCESSFUL                         ║');
    console.log('║                                                                ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Get counts
    const tables = { categories: 'categories', products: 'products', coupons: 'coupons', shipping_zones: 'shipping zones' };
    console.log('Data in the database:');
    for (const [table, label] of Object.entries(tables)) {
      const result = await client.query(`SELECT COUNT(*) FROM ${table}`);
      console.log(`  ✅ ${result.rows[0].count} ${label}`);
    }

    console.log('\nNext step:');
    console.log('Create vendor account: node scripts/createVendor.js\n');

  } catch (error) {
    console.error('\n❌ Seed failed:', error.message);
    if (error.code) {
      console.error('Error code:', error.code);
    }
    process.exit(1);
  } finally {
    await client.end();
  }
}

runSeed();
