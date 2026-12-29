/**
 * Notification System Verification Script
 * Run this to check if notifications are set up correctly
 * 
 * Usage: node check-notifications.js
 */

import pool from './src/config/database.js';

console.log('\n🔍 Checking Notification System Setup...\n');
console.log('========================================\n');

async function checkNotifications() {
  try {
    // Check 1: vendor_notifications table exists
    console.log('1️⃣ Checking vendor_notifications table...');
    const tableCheck = await pool.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables 
        WHERE table_name = 'vendor_notifications'
      );
    `);
    
    if (tableCheck.rows[0].exists) {
      console.log('   ✅ vendor_notifications table exists\n');
    } else {
      console.log('   ❌ vendor_notifications table NOT FOUND\n');
      console.log('   👉 Run: migrations/RUN_THIS_TO_FIX_NOTIFICATIONS.sql\n');
      return;
    }

    // Check 2: products table has vendor_id column
    console.log('2️⃣ Checking products.vendor_id column...');
    const columnCheck = await pool.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.columns 
        WHERE table_name = 'products' AND column_name = 'vendor_id'
      );
    `);
    
    if (columnCheck.rows[0].exists) {
      console.log('   ✅ products.vendor_id column exists\n');
    } else {
      console.log('   ❌ products.vendor_id column NOT FOUND\n');
      console.log('   👉 Run: migrations/RUN_THIS_TO_FIX_NOTIFICATIONS.sql\n');
      return;
    }

    // Check 3: Count vendors
    console.log('3️⃣ Checking vendors...');
    const vendorCount = await pool.query(`
      SELECT COUNT(*) as count FROM vendor_profile;
    `);
    console.log(`   ✅ Found ${vendorCount.rows[0].count} vendor(s)\n`);

    if (vendorCount.rows[0].count === 0) {
      console.log('   ⚠️  No vendors found. Create a vendor account first.\n');
    }

    // Check 4: Count products
    console.log('4️⃣ Checking products...');
    const productCount = await pool.query(`
      SELECT 
        COUNT(*) as total,
        COUNT(vendor_id) as with_vendor
      FROM products;
    `);
    
    const total = parseInt(productCount.rows[0].total);
    const withVendor = parseInt(productCount.rows[0].with_vendor);
    
    console.log(`   ✅ Total products: ${total}`);
    console.log(`   ✅ Products with vendor: ${withVendor}\n`);
    
    if (withVendor === 0 && total > 0) {
      console.log('   ❌ No products have vendor_id assigned!\n');
      console.log('   👉 Run: migrations/RUN_THIS_TO_FIX_NOTIFICATIONS.sql\n');
      return;
    } else if (withVendor < total) {
      console.log(`   ⚠️  ${total - withVendor} products missing vendor_id\n`);
    }

    // Check 5: Count notifications
    console.log('5️⃣ Checking notifications...');
    const notifCount = await pool.query(`
      SELECT COUNT(*) as count FROM vendor_notifications;
    `);
    console.log(`   ✅ Total notifications: ${notifCount.rows[0].count}\n`);

    // Check 6: Show recent notifications
    if (parseInt(notifCount.rows[0].count) > 0) {
      console.log('6️⃣ Recent notifications:');
      const recentNotifs = await pool.query(`
        SELECT 
          vn.type,
          vn.title,
          vn.message,
          vn.is_read,
          vn.created_at,
          p.email as vendor_email
        FROM vendor_notifications vn
        JOIN vendor_profile p ON vn.vendor_id = p.id
        ORDER BY vn.created_at DESC
        LIMIT 5;
      `);
      
      recentNotifs.rows.forEach((notif, index) => {
        console.log(`   ${index + 1}. [${notif.type}] ${notif.title}`);
        console.log(`      Vendor: ${notif.vendor_email}`);
        console.log(`      Read: ${notif.is_read ? '✅' : '❌'}`);
        console.log(`      Created: ${notif.created_at}`);
        console.log('');
      });
    }

    // Check 7: Triggers
    console.log('7️⃣ Checking database triggers...');
    const triggers = await pool.query(`
      SELECT trigger_name, event_object_table
      FROM information_schema.triggers
      WHERE trigger_name LIKE '%notification%'
      ORDER BY event_object_table;
    `);
    
    if (triggers.rows.length > 0) {
      triggers.rows.forEach(t => {
        console.log(`   ✅ ${t.trigger_name} on ${t.event_object_table}`);
      });
      console.log('');
    } else {
      console.log('   ⚠️  No notification triggers found\n');
      console.log('   👉 Run: migrations/RUN_THIS_TO_FIX_NOTIFICATIONS.sql\n');
    }

    // Final verdict
    console.log('========================================\n');
    
    if (
      vendorCount.rows[0].count > 0 &&
      withVendor === total &&
      total > 0 &&
      triggers.rows.length > 0
    ) {
      console.log('🎉 NOTIFICATION SYSTEM IS READY!\n');
      console.log('Next steps:');
      console.log('  1. Restart your backend server');
      console.log('  2. Login to vendor dashboard');
      console.log('  3. Register a new customer or place an order');
      console.log('  4. Check the bell icon in vendor dashboard\n');
    } else {
      console.log('⚠️  NOTIFICATION SYSTEM NEEDS SETUP\n');
      console.log('Follow these steps:');
      console.log('  1. Run: migrations/RUN_THIS_TO_FIX_NOTIFICATIONS.sql');
      console.log('  2. Restart backend server');
      console.log('  3. Run this script again to verify\n');
    }

  } catch (error) {
    console.error('❌ Error checking notifications:', error.message);
    console.error('\nMake sure:');
    console.error('  - Database is running');
    console.error('  - .env.local has correct DATABASE_URL');
    console.error('  - You can connect to the database\n');
  } finally {
    await pool.end();
  }
}

checkNotifications();
