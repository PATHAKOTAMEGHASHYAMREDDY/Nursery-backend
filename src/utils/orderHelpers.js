import { pool } from '../config/database.js';
import { checkStockAndNotify } from './notifications.js';

/**
 * Run an optional statement inside a transaction.
 * If it fails, only this statement is undone and the transaction continues.
 */
export const runOptional = async (client, label, action) => {
  await client.query('SAVEPOINT optional_step');
  try {
    const result = await action();
    await client.query('RELEASE SAVEPOINT optional_step');
    return result;
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT optional_step');
    console.warn(`${label} skipped:`, error.message);
    return null;
  }
};

export const addStatusHistory = (client, orderId, status, notes, changedBy = null) =>
  runOptional(client, 'Order status history', () =>
    client.query(
      `INSERT INTO order_status_history (order_id, status, notes, changed_by)
       VALUES ($1, $2, $3, $4)`,
      [orderId, status, notes, changedBy]
    )
  );

/**
 * Put the stock and the coupon back after a cancel.
 * Must run in the same transaction that locks the order and sets it to cancelled.
 */
export const releaseOrder = async (client, orderId) => {
  const items = await client.query(
    `SELECT product_id, SUM(quantity)::int as quantity
     FROM order_items
     WHERE order_id = $1 AND product_id IS NOT NULL
     GROUP BY product_id
     ORDER BY product_id`,
    [orderId]
  );

  const movements = [];
  for (const item of items.rows) {
    const updated = await client.query(
      `UPDATE products
       SET stock_quantity = stock_quantity + $1,
           sales_count = GREATEST(COALESCE(sales_count, 0) - $1, 0)
       WHERE id = $2
       RETURNING stock_quantity`,
      [item.quantity, item.product_id]
    );
    if (updated.rows.length > 0) {
      const newStock = updated.rows[0].stock_quantity;
      movements.push({
        productId: item.product_id,
        type: 'return',
        previousStock: newStock - item.quantity,
        newStock,
        referenceId: orderId,
        notes: 'Order cancelled',
      });
    }
  }

  await runOptional(client, 'Coupon release', async () => {
    const usage = await client.query(
      'DELETE FROM coupon_usage WHERE order_id = $1 RETURNING coupon_id',
      [orderId]
    );
    for (const row of usage.rows) {
      await client.query(
        'UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1',
        [row.coupon_id]
      );
    }
  });

  return movements;
};

/**
 * Save stock changes to the history and warn vendors about low stock.
 * Runs after the main work is saved and never throws.
 */
export const recordStockChanges = async (movements, userId = null) => {
  for (const movement of movements) {
    const { productId, productName, type, previousStock, newStock, referenceId = null, notes = null } = movement;
    if (previousStock === newStock) continue;
    try {
      await pool.query(
        `INSERT INTO stock_movements
           (product_id, movement_type, quantity, previous_stock, new_stock, reference_id, notes, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [productId, type, newStock - previousStock, previousStock, newStock, referenceId, notes, userId]
      );
    } catch (error) {
      console.warn('Stock history skipped:', error.message);
    }
    if (productName) await checkStockAndNotify(productName, previousStock, newStock);
  }
};
