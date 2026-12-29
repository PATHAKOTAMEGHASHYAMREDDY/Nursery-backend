import express from 'express';
import { authenticate } from '../middlewares/auth.js';
import { customersOnly } from '../middlewares/requireRole.js';
import {
  createRazorpayOrder,
  fetchRazorpayOrder,
  verifyRazorpaySignature,
} from '../config/razorpay.js';
import pool from '../config/database.js';
import { sendOrderConfirmationEmail } from '../config/email.js';
import shippingRoutes from './checkout/shippingRoutes.js';
import { notifyNewOrder } from '../utils/notifications.js';
import { addStatusHistory, recordStockChanges } from '../utils/orderHelpers.js';
import {
  CheckoutError,
  calculateOrder,
  calculateTotals,
  evaluateCoupon,
  readQuote,
  signQuote,
  withTaxAmount,
} from '../utils/pricing.js';

const router = express.Router();

/** Send a clear message for known problems, and a general one for the rest */
const sendError = (res, error, fallbackMessage) => {
  if (error instanceof CheckoutError) {
    return res.status(error.statusCode).json({ success: false, message: error.message, ...error.extra });
  }
  console.error(`${fallbackMessage}:`, error);
  return res.status(500).json({ success: false, message: fallbackMessage });
};

const orderSummary = (order) => ({
  subtotal: order.subtotal,
  discount: order.discount,
  shipping: order.shipping,
  tax: order.tax,
  total: order.total,
});

// Mount shipping routes
router.use('/', shippingRoutes);

/**
 * @route   POST /api/v1/checkout/razorpay/create
 * @desc    Create Razorpay order. The amount is always worked out here, never taken from the web.
 * @access  Private
 */
router.post('/razorpay/create', authenticate, customersOnly, async (req, res) => {
  try {
    const { items, couponCode, shippingAddressId } = req.body;
    const request = { items, couponCode, shippingAddressId };

    const order = await calculateOrder(pool, { userId: req.user.id, ...request });

    if (order.total < 1) {
      throw new CheckoutError('Online payment needs an order total of at least ₹1');
    }

    const razorpayOrder = await createRazorpayOrder(order.total, 'INR', {
      userId: req.user.id,
      addressId: shippingAddressId,
    });

    res.json({
      success: true,
      data: {
        orderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        keyId: process.env.RAZORPAY_KEY_ID,
        summary: orderSummary(order),
        quoteToken: signQuote({ userId: req.user.id, razorpayOrderId: razorpayOrder.id, request, order }),
      },
    });
  } catch (error) {
    sendError(res, error, 'Failed to create payment order');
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
    const { couponCode, orderAmount } = req.body;

    if (!couponCode) {
      throw new CheckoutError('Coupon code is required');
    }

    const amount = Number(orderAmount);
    const { coupon } = await evaluateCoupon(pool, {
      code: couponCode,
      userId: req.user.id,
      // Without an amount, the minimum order is checked later when the order is placed
      subtotal: amount > 0 ? amount : Infinity,
    });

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
    sendError(res, error, 'Failed to validate coupon');
  }
});

/**
 * @route   POST /api/v1/checkout/place-order
 * @desc    Place order after successful payment
 * @access  Private
 */
router.post('/place-order', authenticate, customersOnly, async (req, res) => {
  const {
    shippingAddressId,
    paymentMethod,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    quoteToken,
    items,
    couponCode,
  } = req.body;
  const userId = req.user.id;
  const isOnline = paymentMethod === 'razorpay';

  let quote = null;
  let paidAmount = null;

  try {
    // Only allow COD and Razorpay
    if (!['cod', 'razorpay'].includes(paymentMethod)) {
      throw new CheckoutError('Invalid payment method');
    }

    if (isOnline) {
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        throw new CheckoutError('Missing Razorpay payment details');
      }
      if (!verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
        throw new CheckoutError('Invalid payment signature');
      }

      // The signed quote says what this payment was for. Without it, ask Razorpay.
      quote = readQuote(quoteToken, {
        userId,
        razorpayOrderId,
        request: { items, couponCode, shippingAddressId },
      });
      if (quote) {
        paidAmount = quote.total;
      } else {
        const razorpayOrder = await fetchRazorpayOrder(razorpayOrderId);
        if (razorpayOrder.notes?.userId && razorpayOrder.notes.userId !== userId) {
          throw new CheckoutError('This payment belongs to a different account');
        }
        paidAmount = Number(razorpayOrder.amount) / 100;
      }
    }
  } catch (error) {
    return sendError(res, error, 'Failed to place order');
  }

  const client = await pool.connect();
  let savedOrder;
  let pricing;

  try {
    await client.query('BEGIN');

    // Prices always come from the database, never from the web.
    // Rows are locked so two orders cannot take the same stock or coupon use.
    pricing = await calculateOrder(client, {
      userId,
      items,
      couponCode,
      shippingAddressId,
      quote,
      lock: true,
    });

    if (isOnline && Math.round(paidAmount * 100) !== Math.round(pricing.total * 100)) {
      throw new CheckoutError('Paid amount does not match the order total');
    }

    const { address, coupon } = pricing;
    const now = new Date();
    const orderNumber = `ORD${Date.now()}${Math.floor(Math.random() * 1000)}`;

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
        userId,
        orderNumber,
        isOnline ? 'paid' : 'pending',
        isOnline ? 'completed' : 'pending',
        paymentMethod,
        pricing.subtotal,
        pricing.discount,
        pricing.shipping,
        pricing.total,
        address.full_name,
        address.phone,
        `${address.address_line1}${address.address_line2 ? ', ' + address.address_line2 : ''}`,
        address.city,
        address.state,
        address.pin_code,
        coupon ? coupon.code : null,
        now,
        isOnline ? now : null,
        isOnline ? now : null,
      ]
    );

    const order = orderResult.rows[0];

    for (const item of pricing.items) {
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

      await client.query(
        `UPDATE products
         SET stock_quantity = stock_quantity - $1, sales_count = COALESCE(sales_count, 0) + $1
         WHERE id = $2`,
        [item.quantity, item.product.id]
      );
    }

    // Record coupon usage
    if (coupon) {
      await client.query(
        `INSERT INTO coupon_usage (user_id, coupon_id, order_id, discount_amount)
         VALUES ($1, $2, $3, $4)`,
        [userId, coupon.id, order.id, pricing.discount]
      );
      await client.query(
        'UPDATE coupons SET used_count = used_count + 1, updated_at = NOW() WHERE id = $1',
        [coupon.id]
      );
    }

    // Store payment record for Razorpay
    if (isOnline) {
      await client.query(
        `INSERT INTO payments (
          order_id, razorpay_order_id, razorpay_payment_id, razorpay_signature,
          payment_method, amount, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [order.id, razorpayOrderId, razorpayPaymentId, razorpaySignature, 'razorpay', pricing.total, 'success']
      );
    }

    await addStatusHistory(
      client,
      order.id,
      order.status,
      isOnline ? 'Order placed and paid online' : 'Order placed (cash on delivery)',
      userId
    );

    await client.query('COMMIT');
    savedOrder = withTaxAmount(order);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    return sendError(res, error, 'Failed to place order');
  } finally {
    client.release();
  }

  res.status(201).json({
    success: true,
    message: 'Order placed successfully',
    data: savedOrder,
  });

  // The order is saved. Notifications and email run after the reply and cannot affect it.
  try {
    await notifyNewOrder(savedOrder.id, savedOrder.order_number, pricing.total);
    await recordStockChanges(
      pricing.items.map((item) => ({
        productId: item.product.id,
        productName: item.product.name,
        type: 'sale',
        previousStock: item.product.stock_quantity,
        newStock: item.product.stock_quantity - item.quantity,
        referenceId: savedOrder.id,
        notes: `Order ${savedOrder.order_number}`,
      })),
      userId
    );
    await sendOrderConfirmationEmail(req.user.email, {
      name: req.user.full_name,
      order: savedOrder,
      items: pricing.items.map((item) => ({
        name: item.product.name,
        quantity: item.quantity,
        subtotal: item.itemSubtotal,
      })),
    });
  } catch (error) {
    console.error('After-order tasks error:', error);
  }
});

/**
 * @route   POST /api/v1/checkout/calculate
 * @desc    Calculate order total, exactly as place-order does
 * @access  Private
 */
router.post('/calculate', authenticate, async (req, res) => {
  try {
    const { items, cartItems, shippingAddressId, couponCode } = req.body;

    // Older format: only prices and quantities, no product ids
    if (!items && Array.isArray(cartItems) && !cartItems.some((item) => item.productId)) {
      const subtotal = cartItems.reduce(
        (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
        0
      );
      const { discount } = couponCode
        ? await evaluateCoupon(pool, { code: couponCode, userId: req.user.id, subtotal })
        : { discount: 0 };
      return res.json({ success: true, data: calculateTotals({ subtotal, discount }) });
    }

    const order = await calculateOrder(pool, {
      userId: req.user.id,
      items: items || cartItems,
      couponCode,
      shippingAddressId,
      requireAddress: false,
    });

    res.json({ success: true, data: orderSummary(order) });
  } catch (error) {
    sendError(res, error, 'Failed to calculate total');
  }
});

export default router;
