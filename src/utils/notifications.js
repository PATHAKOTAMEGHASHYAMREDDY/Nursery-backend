import { query } from '../config/database.js';

/**
 * Create a notification for a vendor
 */
export async function createNotification(vendorId, type, title, message, link = null) {
  try {
    
    const insertQuery = `
      INSERT INTO vendor_notifications (vendor_id, type, title, message, link)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *
    `;
    
    const result = await query(insertQuery, [vendorId, type, title, message, link]);
    return result.rows[0];
  } catch (error) {
    console.error('❌ Create notification error:', error);
    console.error('   vendorId:', vendorId);
    console.error('   type:', type);
    console.error('   title:', title);
    throw error;
  }
}

const LOW_STOCK_LIMIT = 10;

/** Send the same notification to every vendor */
export async function notifyVendors(type, title, message, link = null) {
  const vendors = await query(`SELECT id FROM vendor_profile`);
  for (const vendor of vendors.rows) {
    await createNotification(vendor.id, type, title, message, link);
  }
  return vendors.rows.length;
}

/**
 * Tell vendors when a product runs low or runs out.
 * Only sent when the stock crosses the limit, not on every sale.
 */
export async function checkStockAndNotify(productName, previousStock, newStock) {
  try {
    if (newStock === 0 && previousStock > 0) {
      await notifyVendors(
        'out_of_stock',
        'Out of Stock',
        `Product "${productName}" is now out of stock.`,
        '/vendor/inventory'
      );
    } else if (newStock > 0 && newStock <= LOW_STOCK_LIMIT && previousStock > LOW_STOCK_LIMIT) {
      await notifyVendors(
        'low_stock',
        'Low Stock Alert',
        `Product "${productName}" is running low. Only ${newStock} units left.`,
        '/vendor/inventory'
      );
    }
  } catch (error) {
    console.error('Stock notification error:', error.message);
  }
}

/**
 * Create notification for new order
 */
export async function notifyNewOrder(orderId, orderNumber, totalAmount) {
  try {
    
    // Get all vendors and notify them
    const vendorsQuery = `SELECT id FROM vendor_profile`;
    const vendorsResult = await query(vendorsQuery);
    
    for (const vendor of vendorsResult.rows) {
      await createNotification(
        vendor.id,
        'new_order',
        'New Order Received',
        `Order #${orderNumber} has been placed. Total: ₹${totalAmount.toFixed(2)}`,
        `/vendor/orders/${orderId}`
      );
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
    
    // Get product name
    const productQuery = `SELECT name FROM products WHERE id = $1`;
    const productResult = await query(productQuery, [productId]);
    
    if (productResult.rows.length > 0) {
      const productName = productResult.rows[0].name;
      
      // Notify all vendors
      const vendorsQuery = `SELECT id FROM vendor_profile`;
      const vendorsResult = await query(vendorsQuery);
      
      for (const vendor of vendorsResult.rows) {
        await createNotification(
          vendor.id,
          'new_review',
          'New Review Received',
          `Product "${productName}" received a ${rating}-star review.`,
          '/vendor/reviews'
        );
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
    
    // Get all vendors
    const vendorsQuery = `
      SELECT id FROM vendor_profile
    `;
    
    const result = await query(vendorsQuery);
    
    // Notify all vendors (or you can customize this logic)
    for (const vendor of result.rows) {
      await createNotification(
        vendor.id,
        'new_customer',
        'New Customer Registered',
        `New customer "${customerName}" has joined the platform.`,
        '/vendor/customers'
      );
    }
  } catch (error) {
    console.error('❌ New customer notification error:', error);
  }
}
