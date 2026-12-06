import express from 'express';
import { authenticate } from '../middlewares/auth.js';
import pool from '../config/database.js';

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
      ORDER BY discount_value DESC, created_at DESC
    `;

    const result = await pool.query(queryText);

    res.json({
      success: true,
      data: result.rows
    });
  } catch (error) {
    console.error('Get active coupons error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch coupons',
      error: error.message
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

    // Fetch coupon details
    const couponQuery = `
      SELECT *
      FROM coupons
      WHERE UPPER(code) = UPPER($1)
    `;

    const result = await pool.query(couponQuery, [code]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Invalid coupon code'
      });
    }

    const coupon = result.rows[0];

    // Check if user has already used this coupon
    const usageCheck = await pool.query(
      `SELECT * FROM coupon_usage 
       WHERE user_id = $1 AND coupon_id = $2`,
      [req.user.id, coupon.id]
    );

    if (usageCheck.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already used this coupon',
        alreadyUsed: true
      });
    }

    // Validate coupon
    const now = new Date();

    // Check if active
    if (!coupon.is_active) {
      return res.status(400).json({
        success: false,
        message: 'This coupon is no longer active'
      });
    }

    // Check validity period
    if (new Date(coupon.valid_from) > now) {
      return res.status(400).json({
        success: false,
        message: 'This coupon is not yet valid'
      });
    }

    if (new Date(coupon.valid_to) < now) {
      return res.status(400).json({
        success: false,
        message: 'This coupon has expired'
      });
    }

    // Check usage limit
    if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
      return res.status(400).json({
        success: false,
        message: 'This coupon has reached its usage limit'
      });
    }

    // Check minimum order value
    if (coupon.min_order_value && orderAmount < coupon.min_order_value) {
      return res.status(400).json({
        success: false,
        message: `Minimum order value of ₹${coupon.min_order_value} required for this coupon`
      });
    }

    // Calculate discount
    let discountAmount = 0;

    if (coupon.discount_type === 'percentage') {
      discountAmount = (orderAmount * coupon.discount_value) / 100;

      // Apply max discount cap if exists
      if (coupon.max_discount && discountAmount > coupon.max_discount) {
        discountAmount = coupon.max_discount;
      }
    } else if (coupon.discount_type === 'fixed') {
      discountAmount = coupon.discount_value;

      // Discount cannot exceed order amount
      if (discountAmount > orderAmount) {
        discountAmount = orderAmount;
      }
    }

    // Round to 2 decimal places
    discountAmount = Math.round(discountAmount * 100) / 100;

    res.json({
      success: true,
      message: 'Coupon applied successfully',
      data: {
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        discount_amount: discountAmount,
        final_amount: orderAmount - discountAmount
      }
    });
  } catch (error) {
    console.error('Validate coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate coupon',
      error: error.message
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
