import { query } from '../config/database.js';

/**
 * Create a notification for a vendor
 */
export async function createNotification(vendorId, type, title, message, link = null) {
  try {
    console.log(`🔔 Creating notification:`, { vendorId, type, title });
    
    const insertQuery = `
      INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    
    const result = await query(insertQuery, [vendorId, type, title, message, link]);
    console.log(`✅ Notification inserted with ID: ${result.rows[0]?.id}`);
    return result.rows[0];
  } catch (error) {
    console.error('❌ Create notification error:', error);
    console.error('   vendorId:', vendorId);
    console.error('   type:', type);
    console.error('   title:', title);
    throw error;
  }
}

/**
 * Check stock and create notifications if needed
 */
export async function checkStockAndNotify(productId, vendorId, stockQuantity, productName) {
  try {
    // Out of stock notification
    if (stockQuantity === 0) {
      await createNotification(
        vendorId,
        'out_of_stock',
        'Out of Stock',
        `Product "${productName}" is now out of stock.`,
        '/vendor/inventory'
      );
    }
    // Low stock notification (1-10 units)
    else if (stockQuantity > 0 && stockQuantity <= 10) {
      await createNotification(
        vendorId,
        'low_stock',
        'Low Stock Alert',
        `Product "${productName}" is running low. Only ${stockQuantity} units left.`,
        '/vendor/inventory'
      );
    }
  } catch (error) {
    console.error('Stock notification error:', error);
  }
}

/**
 * Create notification for new order
 */
export async function notifyNewOrder(orderId, orderNumber, totalAmount) {
  try {
    console.log(`📧 Creating notification for order: ${orderNumber}`);
    
    // Get all vendors and notify them
    const vendorsQuery = `SELECT id FROM profiles WHERE role = 'vendor'`;
    const vendorsResult = await query(vendorsQuery);
    
    console.log(`📧 Found ${vendorsResult.rows.length} vendor(s) to notify`);
    
    for (const vendor of vendorsResult.rows) {
      const notification = await createNotification(
        vendor.id,
        'new_order',
        'New Order Received',
        `Order #${orderNumber} has been placed. Total: ₹${totalAmount.toFixed(2)}`,
        `/vendor/orders/${orderId}`
      );
      
      console.log(`✅ Notification created for vendor ${vendor.id}:`, notification);
    }
  } catch (error) {
    console.error('❌ New order notification error:', error);
  }
}

/**
 * Create notification for new review
 */
export async function notifyNewReview(reviewId, productId, rating) {
  try {
    console.log(`⭐ Creating notification for review on product: ${productId}`);
    
    // Get product name
    const productQuery = `SELECT name FROM products WHERE id = $1`;
    const productResult = await query(productQuery, [productId]);
    
    if (productResult.rows.length > 0) {
      const productName = productResult.rows[0].name;
      
      // Notify all vendors
      const vendorsQuery = `SELECT id FROM profiles WHERE role = 'vendor'`;
      const vendorsResult = await query(vendorsQuery);
      
      console.log(`⭐ Found ${vendorsResult.rows.length} vendor(s) to notify`);
      
      for (const vendor of vendorsResult.rows) {
        const notification = await createNotification(
          vendor.id,
          'new_review',
          'New Review Received',
          `Product "${productName}" received a ${rating}-star review.`,
          '/vendor/reviews'
        );
        
        console.log(`✅ Review notification created for vendor ${vendor.id}`);
      }
    } else {
      console.warn(`⚠️ Product ${productId} not found for review notification`);
    }
  } catch (error) {
    console.error('❌ New review notification error:', error);
  }
}

/**
 * Create notification for new customer
 */
export async function notifyNewCustomer(customerName) {
  try {
    console.log(`👤 Creating notification for new customer: ${customerName}`);
    
    // Get all vendors
    const vendorsQuery = `
      SELECT id FROM profiles WHERE role = 'vendor'
    `;
    
    const result = await query(vendorsQuery);
    console.log(`👤 Found ${result.rows.length} vendors to notify`);
    
    // Notify all vendors (or you can customize this logic)
    for (const vendor of result.rows) {
      const notification = await createNotification(
        vendor.id,
        'new_customer',
        'New Customer Registered',
        `New customer "${customerName}" has joined the platform.`,
        '/vendor/customers'
      );
      console.log(`✅ Customer notification created for vendor ${vendor.id}`);
    }
  } catch (error) {
    console.error('❌ New customer notification error:', error);
  }
}
