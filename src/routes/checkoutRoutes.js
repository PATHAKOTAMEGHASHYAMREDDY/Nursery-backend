import express from 'express';
import { authenticate } from '../middlewares/auth.js';
import {
  createRazorpayOrder,
  verifyRazorpaySignature,
} from '../config/razorpay.js';
import pool from '../config/database.js';
import shippingRoutes from './checkout/shippingRoutes.js';
import { notifyNewOrder } from '../utils/notifications.js';

const router = express.Router();

// Mount shipping routes
router.use('/', shippingRoutes);

/**
 * @route   POST /api/v1/checkout/razorpay/create
 * @desc    Create Razorpay order
 * @access  Private
 */
router.post('/razorpay/create', authenticate, async (req, res) => {
  try {
    const { amount, notes } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid amount',
      });
    }

    // Create Razorpay order
    const razorpayOrder = await createRazorpayOrder(amount, 'INR', {
      userId: req.user.id,
      ...notes,
    });

    res.json({
      success: true,
      data: {
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
      },
    });
  } catch (error) {
    console.error('Error creating Razorpay order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create payment order',
      error: error.message,
    });
  }
});

/**
 * @route   POST /api/v1/checkout/razorpay/verify
 * @desc    Verify Razorpay payment signature
 * @access  Private
 */
router.post('/razorpay/verify', authenticate, async (req, res) => {
  try {
    const {
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        success: false,
        message: 'Missing payment details',
      });
    }

    // Verify signature
    const isValid = verifyRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature
    );

    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment signature',
      });
    }

    res.json({
      success: true,
      message: 'Payment verified successfully',
      data: {
        razorpayOrderId,
        razorpayPaymentId,
      },
    });
  } catch (error) {
    console.error('Error verifying payment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify payment',
      error: error.message,
    });
  }
});

/**
 * @route   POST /api/v1/checkout/validate-coupon
 * @desc    Validate coupon and check if user can use it
 * @access  Private
 */
router.post('/validate-coupon', authenticate, async (req, res) => {
  try {
    const { couponCode } = req.body;

    if (!couponCode) {
      return res.status(400).json({
        success: false,
        message: 'Coupon code is required',
      });
    }

    // Get coupon details
    const couponResult = await pool.query(
      `SELECT * FROM coupons 
       WHERE UPPER(code) = UPPER($1) AND is_active = true`,
      [couponCode]
    );

    if (couponResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Invalid coupon code',
      });
    }

    const coupon = couponResult.rows[0];

    // Check if user has already used this coupon
    const usageResult = await pool.query(
      `SELECT * FROM coupon_usage 
       WHERE user_id = $1 AND coupon_id = $2`,
      [req.user.id, coupon.id]
    );

    if (usageResult.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'You have already used this coupon',
        alreadyUsed: true,
      });
    }

    // Check expiry date (fix: use valid_to instead of expiry_date)
    if (coupon.valid_to && new Date(coupon.valid_to) < new Date()) {
      return res.status(400).json({
        success: false,
        message: 'This coupon has expired',
      });
    }

    // Check valid_from
    if (coupon.valid_from && new Date(coupon.valid_from) > new Date()) {
      return res.status(400).json({
        success: false,
        message: 'This coupon is not yet valid',
      });
    }

    // Check usage limit
    if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
      return res.status(400).json({
        success: false,
        message: 'This coupon has reached its usage limit',
      });
    }

    res.json({
      success: true,
      message: 'Coupon is valid',
      coupon: {
        id: coupon.id,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        max_discount: coupon.max_discount,
        min_order_value: coupon.min_order_value,
      },
    });
  } catch (error) {
    console.error('Validate coupon error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to validate coupon',
    });
  }
});

/**
 * @route   POST /api/v1/checkout/place-order
 * @desc    Place order after successful payment
 * @access  Private
 */
router.post('/place-order', authenticate, async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const {
      shippingAddressId,
      paymentMethod,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      items,
      couponCode,
    } = req.body;

    // Validate items array
    if (!items || !Array.isArray(items) || items.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Cart items are required',
      });
    }

    // Validate each item quantity
    for (const item of items) {
      if (!item.productId || !item.quantity || typeof item.quantity !== 'number' || item.quantity <= 0 || !Number.isInteger(item.quantity)) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Invalid product quantity. Must be a positive integer.',
        });
      }
    }

    // Only allow COD and Razorpay
    if (!['cod', 'razorpay'].includes(paymentMethod)) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Invalid payment method',
      });
    }

    // Verify payment if Razorpay
    if (paymentMethod === 'razorpay') {
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Missing Razorpay payment details',
        });
      }

      const isValid = verifyRazorpaySignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature
      );

      if (!isValid) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Invalid payment signature',
        });
      }

      // TODO: Verify payment amount matches order total by fetching from Razorpay API
      // For now, signature verification provides basic security
    }

    // Get shipping address details
    const addressResult = await client.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [shippingAddressId, req.user.id]
    );

    if (addressResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Shipping address not found',
      });
    }

    const address = addressResult.rows[0];

    // ============================================================
    // SERVER-SIDE PRICE CALCULATION (Security Fix)
    // Never trust client prices - recalculate from database
    // ============================================================

    let subtotal = 0;
    const verifiedItems = [];
    
    // Aggregate quantities per product to handle duplicate items (security fix)
    const itemsByProduct = new Map();
    for (const item of items) {
      const existing = itemsByProduct.get(item.productId) || { productId: item.productId, quantity: 0 };
      existing.quantity += item.quantity;
      itemsByProduct.set(item.productId, existing);
    }

    // Verify products exist, check stock, and calculate subtotal
    // Use FOR UPDATE to prevent race conditions (security fix)
    for (const [productId, aggregatedItem] of itemsByProduct) {
      const productResult = await client.query(
        `SELECT 
          p.id, p.name, p.slug, p.mrp, p.sale_price, p.stock_quantity,
          COALESCE(
            (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1),
            NULL
          ) as image_url
        FROM products p
        WHERE p.id = $1 AND p.is_active = true
        FOR UPDATE`,
        [productId]
      );

      if (productResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Product not found or inactive: ${productId}`,
        });
      }

      const product = productResult.rows[0];

      // Check stock availability (now uses aggregated quantity)
      if (product.stock_quantity < aggregatedItem.quantity) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for ${product.name}. Available: ${product.stock_quantity}, Requested: ${aggregatedItem.quantity}`,
        });
      }

      // Use DB price, not client price
      const actualPrice = product.sale_price || product.mrp;
      const itemSubtotal = actualPrice * aggregatedItem.quantity;
      subtotal += itemSubtotal;

      verifiedItems.push({
        productId: product.id,
        quantity: aggregatedItem.quantity,
        product,
        actualPrice,
        itemSubtotal,
      });
    }

    // Calculate discount from coupon
    let discount = 0;
    let couponId = null;

    if (couponCode) {
      const couponResult = await client.query(
        `SELECT * FROM coupons 
         WHERE UPPER(code) = UPPER($1) AND is_active = true`,
        [couponCode]
      );

      if (couponResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Invalid coupon code',
        });
      }

      const coupon = couponResult.rows[0];
      couponId = coupon.id;

      // Check if user already used this coupon
      const usageResult = await client.query(
        `SELECT * FROM coupon_usage 
         WHERE user_id = $1 AND coupon_id = $2`,
        [req.user.id, coupon.id]
      );

      if (usageResult.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'You have already used this coupon',
        });
      }

      // Check expiry (fix: use valid_to instead of expiry_date)
      if (coupon.valid_to && new Date(coupon.valid_to) < new Date()) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'This coupon has expired',
        });
      }

      // Check valid_from
      if (coupon.valid_from && new Date(coupon.valid_from) > new Date()) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'This coupon is not yet valid',
        });
      }

      // Check usage limit
      if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'This coupon has reached its usage limit',
        });
      }

      // Check minimum order value
      if (coupon.min_order_value && subtotal < coupon.min_order_value) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Minimum order value of ₹${coupon.min_order_value} required for this coupon`,
        });
      }

      // Calculate discount
      if (coupon.discount_type === 'percentage') {
        discount = (subtotal * coupon.discount_value) / 100;
        if (coupon.max_discount) {
          discount = Math.min(discount, coupon.max_discount);
        }
      } else {
        discount = coupon.discount_value;
      }

      discount = Math.min(discount, subtotal); // Can't exceed subtotal
    }

    // Calculate shipping (you can add state-based logic here)
    const shipping = 0; // Currently free shipping

    // Calculate total
    const total = subtotal - discount + shipping;

    // ============================================================
    // End of server-side calculation
    // ============================================================

    // Generate order number
    const orderNumber = `ORD${Date.now()}${Math.floor(Math.random() * 1000)}`;

    // Determine order status and payment status based on payment method
    let orderStatus, paymentStatus, confirmedAt, paymentCompletedAt;

    if (paymentMethod === 'razorpay') {
      orderStatus = 'paid';
      paymentStatus = 'completed';
      confirmedAt = new Date();
      paymentCompletedAt = new Date();
    } else if (paymentMethod === 'cod') {
      orderStatus = 'pending';
      paymentStatus = 'pending';
      confirmedAt = null;
      paymentCompletedAt = null;
    }

    // Create order with address snapshot
    const orderResult = await client.query(
      `INSERT INTO orders (
        user_id, order_number, status, payment_status, payment_method,
        subtotal, discount_amount, shipping_charge, total_amount,
        shipping_name, shipping_phone, shipping_address, shipping_city, shipping_state, shipping_pin,
        coupon_code, ordered_at, confirmed_at, payment_completed_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      RETURNING *`,
      [
        req.user.id,
        orderNumber,
        orderStatus,
        paymentStatus,
        paymentMethod,
        subtotal,
        discount,
        shipping,
        total,
        address.full_name,
        address.phone,
        `${address.address_line1}${address.address_line2 ? ', ' + address.address_line2 : ''}`,
        address.city,
        address.state,
        address.pin_code,
        couponCode || null,
        new Date(),
        confirmedAt,
        paymentCompletedAt,
      ]
    );

    const order = orderResult.rows[0];

    // Create order items using verified prices
    for (const item of verifiedItems) {
      await client.query(
        `INSERT INTO order_items (
          order_id, product_id, product_name, product_slug,
          quantity, mrp, sale_price, subtotal, product_image_url
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          order.id,
          item.product.id,
          item.product.name,
          item.product.slug,
          item.quantity,
          item.product.mrp,
          item.actualPrice,
          item.itemSubtotal,
          item.product.image_url,
        ]
      );

      // Decrement stock
      await client.query(
        'UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2',
        [item.quantity, item.product.id]
      );
    }

    // Record coupon usage
    if (couponId) {
      await client.query(
        `INSERT INTO coupon_usage (user_id, coupon_id, order_id, discount_amount)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, coupon_id) DO NOTHING`,
        [req.user.id, couponId, order.id, discount]
      );

      await client.query(
        `UPDATE coupons 
         SET used_count = used_count + 1, updated_at = NOW() 
         WHERE id = $1`,
        [couponId]
      );
    }

    // Store payment record for Razorpay (fix schema mismatch)
    if (paymentMethod === 'razorpay' && razorpayPaymentId) {
      await client.query(
        `INSERT INTO payments (
          order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature,
          payment_method, amount, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          order.id,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySignature,
          'razorpay',
          total,
          'success',
        ]
      );
    }

    await client.query('COMMIT');

    // ⭐ Create notification for vendor after successful order creation
    console.log(`🔔 Attempting to create notification for order ${orderNumber}`);
    try {
      await notifyNewOrder(order.id, orderNumber, total);
    } catch (notifError) {
      // Don't fail the order if notification fails
      console.error('Failed to create order notification:', notifError);
    }

    res.status(201).json({
      success: true,
      message: 'Order placed successfully',
      data: order,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error placing order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to place order',
      error: error.message,
    });
  } finally {
    client.release();
  }
});

/**
 * @route   POST /api/v1/checkout/calculate
 * @desc    Calculate order total
 * @access  Private
 */
router.post('/calculate', authenticate, async (req, res) => {
  try {
    const { cartItems, shippingAddressId, couponCode } = req.body;

    // Calculate subtotal
    let subtotal = 0;
    for (const item of cartItems) {
      subtotal += item.price * item.quantity;
    }

    // Calculate discount
    let discount = 0;
    if (couponCode) {
      const couponResult = await pool.query(
        'SELECT * FROM coupons WHERE code = $1 AND is_active = true',
        [couponCode]
      );

      if (couponResult.rows.length > 0) {
        const coupon = couponResult.rows[0];
        if (coupon.discount_type === 'percentage') {
          discount = (subtotal * coupon.discount_value) / 100;
          if (coupon.max_discount) {
            discount = Math.min(discount, coupon.max_discount);
          }
        } else {
          discount = coupon.discount_value;
        }
      }
    }

    // Calculate shipping (free for now, can add logic based on address)
    const shipping = 0;

    // Calculate tax (18% GST)
    const tax = (subtotal - discount) * 0.18;

    // Calculate total
    const total = subtotal - discount + shipping + tax;

    res.json({
      success: true,
      data: {
        subtotal: parseFloat(subtotal.toFixed(2)),
        discount: parseFloat(discount.toFixed(2)),
        shipping: parseFloat(shipping.toFixed(2)),
        tax: parseFloat(tax.toFixed(2)),
        total: parseFloat(total.toFixed(2)),
      },
    });
  } catch (error) {
    console.error('Error calculating total:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to calculate total',
      error: error.message,
    });
  }
});

export default router;
