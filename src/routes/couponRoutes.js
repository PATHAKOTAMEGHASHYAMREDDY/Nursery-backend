import express from 'express';
import { authenticate } from '../middlewares/auth.js';
import pool from '../config/database.js';
import { CheckoutError, evaluateCoupon, round2 } from '../utils/pricing.js';

const router = express.Router();

/**
 * Get all active coupons for customers
 * GET /api/v1/coupons/active
 */
router.get('/active', authenticate, async (req, res) => {
  try {
    const queryText = `
      SELECT 
        id,
        code,
        description,
        discount_type,
        discount_value,
        min_order_value,
        max_discount,
        usage_limit,
        used_count,
        valid_from,
        valid_to
      FROM coupons
      WHERE is_active = true 
        AND valid_from <= NOW() 
        AND valid_to >= NOW()
        AND (usage_limit IS NULL OR used_count < usage_limit)
        AND NOT EXISTS (
          SELECT 1 FROM coupon_usage cu WHERE cu.coupon_id = coupons.id AND cu.user_id = $1
        )
      ORDER BY discount_value DESC, created_at DESC
    `;

    const result = await pool.query(queryText, [req.user.id]);

    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Get active coupons error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupons',
    });
  }
});

/**
 * Validate and apply coupon
 * POST /api/v1/coupons/validate
 */
router.post('/validate', authenticate, async (req, res) => {
  try {
    const { code, orderAmount } = req.body;

    if (!code) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code is required'
      });
    }

    if (!orderAmount || orderAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Valid order amount is required'
      });
    }

    const { coupon, discount } = await evaluateCoupon(pool, {
      code,
      userId: req.user.id,
      subtotal: Number(orderAmount),
    });

    res.json({
      success: true,
      message: 'Coupon applied successfully',
      data: {
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        discount_amount: discount,
        final_amount: round2(Number(orderAmount) - discount)
      }
    });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.statusCode).json({ success: false, message: error.message, ...error.extra });
    }
    console.error('Validate coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate coupon',
    });
  }
});

/**
 * Increment coupon usage count (DEPRECATED - DO NOT USE)
 * This endpoint has been removed for security reasons.
 * Coupon usage is now tracked automatically during order placement.
 * POST /api/v1/coupons/increment-usage
 */
router.post('/increment-usage', authenticate, async (req, res) => {
  return res.status(410).json({
    success: false,
    message: 'This endpoint has been deprecated. Coupon usage is tracked automatically during order placement.'
  });
});

export default router;
