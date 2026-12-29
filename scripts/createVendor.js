/**
 * Script to create vendor account
 * Run this ONCE to create the main vendor account
 * 
 * Usage: node scripts/createVendor.js
 */

import pkg from 'pg';
const { Client } = pkg;
import bcrypt from 'bcryptjs';
import readline from 'readline';
import dotenv from 'dotenv';
import { resolve } from 'path';

// Load environment variables
dotenv.config({ path: resolve(process.cwd(), '.env.local') });
dotenv.config();

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const question = (query) => new Promise((resolve) => rl.question(query, resolve));

async function createVendorAccount() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    ssl: {
      rejectUnauthorized: false,
    },
  });

  try {
    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                                                                ║');
    console.log('║           🌿 CREATE VENDOR ACCOUNT                            ║');
    console.log('║                                                                ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    // Get vendor details
    const email = (await question('Enter vendor email: ')).trim().toLowerCase(); // login uses lowercase
    const password = await question('Enter vendor password (min 6 characters): ');
    const fullName = await question('Enter vendor full name: ');
    const phone = await question('Enter vendor phone number: ');

    // Validate inputs
    if (!email || !password || password.length < 6) {
      throw new Error('Invalid inputs. Email and password (min 6 chars) are required.');
    }

    console.log('\n📝 Creating vendor account...');

    await client.connect();

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Check if vendor already exists
    const checkResult = await client.query('SELECT id FROM vendor_profile');
    
    if (checkResult.rows.length > 0) {
      throw new Error('A vendor account already exists. Only one vendor is allowed.');
    }

    // Check if email exists
    const emailCheck = await client.query('SELECT id FROM profiles WHERE email = $1', [email]);
    if (emailCheck.rows.length > 0) {
      throw new Error('This email is already used by a customer.');
    }

    // Insert vendor profile
    const result = await client.query(
      `INSERT INTO vendor_profile (email, full_name, phone, password_hash) 
       VALUES ($1, $2, $3, $4) 
       RETURNING id`,
      [email, fullName, phone, hashedPassword]
    );

    const vendorId = result.rows[0].id;

    console.log('✅ Vendor profile created');

    console.log('\n╔════════════════════════════════════════════════════════════════╗');
    console.log('║                                                                ║');
    console.log('║           ✅ VENDOR ACCOUNT CREATED SUCCESSFULLY              ║');
    console.log('║                                                                ║');
    console.log('╚════════════════════════════════════════════════════════════════╝\n');

    console.log('📧 Email:', email);
    console.log('🔑 Password:', '*'.repeat(password.length));
    console.log('👤 Name:', fullName);
    console.log('📱 Phone:', phone);
    console.log('🆔 User ID:', vendorId);
    console.log('\n⚠️  IMPORTANT: Save these credentials securely!\n');

    console.log('Next steps:');
    console.log('1. Start the backend server: npm run dev');
    console.log('2. Login to vendor dashboard with these credentials');
    console.log('3. Update shop settings and add products\n');

  } catch (error) {
    console.error('\n❌ Error creating vendor account:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    rl.close();
    process.exit(0);
  }
}

// Run the script
createVendorAccount();
