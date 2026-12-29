import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get dashboard statistics
 * GET /api/v1/vendor/dashboard/stats
 */
router.get('/stats', async (req, res) => {
  try {
    const { period = '30' } = req.query; // days

    // Validate and sanitize period (prevent SQL injection)
    const validPeriod = parseInt(period, 10);
    if (isNaN(validPeriod) || validPeriod < 1 || validPeriod > 365) {
      return res.status(400).json({
        success: false,
        message: 'Invalid period parameter. Must be a number between 1 and 365.'
      });
    }

    // Overview stats (use parameterized query)
    const statsQuery = `
      SELECT 
        COUNT(*) as total_orders,
        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) as delivered_orders,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_orders,
        SUM(CASE WHEN status IN ('pending', 'confirmed', 'paid', 'shipped') THEN 1 ELSE 0 END) as pending_orders,
        COALESCE(SUM(CASE WHEN payment_status = 'completed' AND status != 'cancelled' THEN total_amount ELSE 0 END), 0) as total_revenue,
        COALESCE(SUM(CASE WHEN payment_status = 'completed' THEN total_amount ELSE 0 END), 0) as gross_revenue,
        COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_amount ELSE 0 END), 0) as delivered_revenue,
        COALESCE(SUM(CASE WHEN refund_status = 'completed' THEN refund_amount ELSE 0 END), 0) as total_refunded,
        COALESCE(SUM(CASE WHEN refund_status = 'pending' THEN refund_amount ELSE 0 END), 0) as pending_refunds,
        COUNT(CASE WHEN refund_status = 'completed' THEN 1 END) as refund_count
      FROM orders
      WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
    `;

    // Product stats
    const productStatsQuery = `
      SELECT 
        COUNT(*) as total_products,
        SUM(CASE WHEN is_active = true THEN 1 ELSE 0 END) as active_products,
        SUM(CASE WHEN stock_quantity = 0 THEN 1 ELSE 0 END) as out_of_stock,
        SUM(CASE WHEN stock_quantity > 0 AND stock_quantity <= 10 THEN 1 ELSE 0 END) as low_stock
      FROM products
    `;

    // Recent orders
    const recentOrdersQuery = `
      SELECT 
        o.id,
        o.order_number,
        o.status,
        o.total_amount,
        o.created_at,
        p.full_name as customer_name
      FROM orders o
      LEFT JOIN profiles p ON o.user_id = p.id
      ORDER BY o.created_at DESC
      LIMIT 5
    `;

    // Top products (use parameterized query)
    const topProductsQuery = `
      SELECT 
        pr.id,
        pr.name,
        pr.slug,
        SUM(oi.quantity) as total_sold,
        SUM(oi.subtotal) as total_revenue,
        (SELECT image_url FROM product_images WHERE product_id = pr.id ORDER BY display_order LIMIT 1) as image_url
      FROM order_items oi
      JOIN products pr ON oi.product_id = pr.id
      JOIN orders o ON oi.order_id = o.id
      WHERE o.status = 'delivered'
        AND o.created_at >= NOW() - ($1 || ' days')::INTERVAL
      GROUP BY pr.id, pr.name, pr.slug
      ORDER BY total_sold DESC
      LIMIT 5
    `;

    // Revenue by day for chart (use parameterized query)
    const revenueChartQuery = `
      SELECT 
        TO_CHAR(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') as date,
        COUNT(*) as order_count,
        COALESCE(SUM(total_amount), 0) as revenue
      FROM orders
      WHERE created_at >= NOW() - ($1 || ' days')::INTERVAL
        AND status != 'cancelled'
        AND payment_status = 'completed'
      GROUP BY 1
      ORDER BY date ASC
    `;

    const [statsResult, productStatsResult, recentOrdersResult, topProductsResult, revenueChartResult] = await Promise.all([
      query(statsQuery, [validPeriod]),
      query(productStatsQuery),
      query(recentOrdersQuery),
      query(topProductsQuery, [validPeriod]),
      query(revenueChartQuery, [validPeriod])
    ]);

    res.json({
      success: true,
      stats: {
        orders: statsResult.rows[0],
        products: productStatsResult.rows[0],
        recent_orders: recentOrdersResult.rows,
        top_products: topProductsResult.rows,
        revenue_chart: revenueChartResult.rows
      }
    });
  } catch (error) {
    console.error('Get dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard statistics'
    });
  }
});

export default router;
