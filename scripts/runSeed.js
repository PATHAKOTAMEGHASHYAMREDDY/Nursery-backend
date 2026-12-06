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
    ssl: {
      rejectUnauthorized: false,
    },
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
    const categoriesResult = await client.query('SELECT COUNT(*) FROM categories');
    const productsResult = await client.query('SELECT COUNT(*) FROM products');
    const couponsResult = await client.query('SELECT COUNT(*) FROM coupons');
    const bannersResult = await client.query('SELECT COUNT(*) FROM banners');
    const shippingRatesResult = await client.query('SELECT COUNT(*) FROM shipping_rates');
    const settingsResult = await client.query('SELECT COUNT(*) FROM shop_settings');

    console.log('Seed data inserted:');
    console.log(`  ✅ ${categoriesResult.rows[0].count} categories`);
    console.log(`  ✅ ${productsResult.rows[0].count} products`);
    console.log(`  ✅ ${couponsResult.rows[0].count} coupons`);
    console.log(`  ✅ ${bannersResult.rows[0].count} banners`);
    console.log(`  ✅ ${shippingRatesResult.rows[0].count} shipping rates`);
    console.log(`  ✅ ${settingsResult.rows[0].count} shop settings`);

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
