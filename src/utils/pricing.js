import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

/**
 * One place for every order calculation.
 * Used by the payment, place-order and calculate endpoints so that the amount
 * the customer pays is always the amount saved on the order.
 */

export const GST_RATE = 0.18;

export const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const formatAmount = (value) => {
  const amount = round2(value);
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
};

/** Error with a message that is safe to show to the customer */
export class CheckoutError extends Error {
  constructor(message, statusCode = 400, extra = {}) {
    super(message);
    this.name = 'CheckoutError';
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

/** Check the item list and join duplicate products into one line */
export const normalizeItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new CheckoutError('Cart items are required');
  }

  const quantities = new Map();
  for (const item of items) {
    const quantity = item?.quantity;
    if (!item?.productId || !Number.isInteger(quantity) || quantity <= 0) {
      throw new CheckoutError('Invalid product quantity. Must be a positive integer.');
    }
    quantities.set(item.productId, (quantities.get(item.productId) || 0) + quantity);
  }

  // Sorted so that two orders always lock products in the same sequence
  return [...quantities.entries()]
    .map(([productId, quantity]) => ({ productId, quantity }))
    .sort((a, b) => (String(a.productId) < String(b.productId) ? -1 : 1));
};

/** Check a coupon for this user and amount, and work out the discount */
export const evaluateCoupon = async (db, { code, userId, subtotal, at = new Date(), lock = false }) => {
  const result = await db.query(
    `SELECT * FROM coupons WHERE UPPER(code) = UPPER($1)${lock ? ' FOR UPDATE' : ''}`,
    [String(code).trim()]
  );
  const coupon = result.rows[0];

  if (!coupon) {
    throw new CheckoutError('Invalid coupon code', 404);
  }

  const usage = await db.query(
    'SELECT 1 FROM coupon_usage WHERE user_id = $1 AND coupon_id = $2',
    [userId, coupon.id]
  );
  if (usage.rows.length > 0) {
    throw new CheckoutError('You have already used this coupon', 400, { alreadyUsed: true });
  }

  if (!coupon.is_active) {
    throw new CheckoutError('This coupon is no longer active');
  }
  if (coupon.valid_from && new Date(coupon.valid_from) > at) {
    throw new CheckoutError('This coupon is not yet valid');
  }
  if (coupon.valid_to && new Date(coupon.valid_to) < at) {
    throw new CheckoutError('This coupon has expired');
  }
  if (coupon.usage_limit && coupon.used_count >= coupon.usage_limit) {
    throw new CheckoutError('This coupon has reached its usage limit');
  }

  // The database returns decimals as text, so convert before comparing
  const minOrder = Number(coupon.min_order_value) || 0;
  if (subtotal < minOrder) {
    throw new CheckoutError(`Minimum order value of ₹${formatAmount(minOrder)} required for this coupon`);
  }

  let discount = Number(coupon.discount_value);
  if (coupon.discount_type === 'percentage') {
    discount = (subtotal * discount) / 100;
    const maxDiscount = Number(coupon.max_discount) || 0;
    if (maxDiscount > 0) discount = Math.min(discount, maxDiscount);
  }

  return { coupon, discount: round2(Math.min(discount, subtotal)) };
};

/** Shipping price for a state. Throws if we do not deliver there. */
export const getShippingForState = async (db, state) => {
  const result = await db.query(
    `SELECT shipping_rate, zone_name
     FROM shipping_zones
     WHERE LOWER(zone_name) = LOWER($1) AND zone_type = 'state'
     LIMIT 1`,
    [String(state || '').trim()]
  );

  if (result.rows.length === 0) {
    throw new CheckoutError('Shipping not available for this state', 400, { shippingUnavailable: true });
  }
  return { rate: round2(result.rows[0].shipping_rate), state: result.rows[0].zone_name };
};

export const calculateTotals = ({ subtotal, discount = 0, shipping = 0 }) => {
  const tax = round2((subtotal - discount) * GST_RATE);
  return {
    subtotal: round2(subtotal),
    discount: round2(discount),
    shipping: round2(shipping),
    tax,
    total: round2(subtotal - discount + shipping + tax),
  };
};

/**
 * Full order calculation from database prices.
 * Pass `lock: true` inside a transaction when the order is about to be saved.
 * Pass `quote` to keep the prices the customer has already paid for.
 */
export const calculateOrder = async (
  db,
  { userId, items, couponCode, shippingAddressId, quote = null, lock = false, requireAddress = true }
) => {
  const lines = normalizeItems(items);
  const quotedPrices = new Map((quote?.items || []).map((item) => [item.id, item.price]));

  let subtotal = 0;
  const verifiedItems = [];

  for (const { productId, quantity } of lines) {
    const result = await db.query(
      `SELECT
         p.id, p.name, p.slug, p.mrp, p.sale_price, p.stock_quantity,
         (SELECT image_url FROM product_images WHERE product_id = p.id ORDER BY display_order LIMIT 1) as image_url
       FROM products p
       WHERE p.id::text = $1 AND p.is_active = true
       ${lock ? 'FOR UPDATE' : ''}`,
      [String(productId)]
    );
    const product = result.rows[0];

    if (!product) {
      throw new CheckoutError('A product in your cart is no longer available. Please remove it and try again.', 400, { productId });
    }
    if (product.stock_quantity < quantity) {
      throw new CheckoutError(
        `Insufficient stock for ${product.name}. Available: ${product.stock_quantity}, Requested: ${quantity}`,
        400,
        { productId }
      );
    }

    const actualPrice = Number(quotedPrices.get(product.id) ?? product.sale_price ?? product.mrp);
    const itemSubtotal = round2(actualPrice * quantity);
    subtotal = round2(subtotal + itemSubtotal);
    verifiedItems.push({ productId: product.id, quantity, product, actualPrice, itemSubtotal });
  }

  let coupon = null;
  let discount = 0;
  if (couponCode) {
    ({ coupon, discount } = await evaluateCoupon(db, {
      code: couponCode,
      userId,
      subtotal,
      at: quote ? new Date(quote.at) : new Date(),
      lock,
    }));
    if (quote) discount = quote.discount;
  }

  let address = null;
  let shipping = 0;
  if (shippingAddressId) {
    const result = await db.query(
      'SELECT * FROM addresses WHERE id::text = $1 AND user_id = $2',
      [String(shippingAddressId), userId]
    );
    address = result.rows[0];
    if (!address) throw new CheckoutError('Shipping address not found');
    shipping = quote ? quote.shipping : (await getShippingForState(db, address.state)).rate;
  } else if (requireAddress) {
    throw new CheckoutError('Shipping address not found');
  }

  return {
    items: verifiedItems,
    coupon,
    address,
    ...calculateTotals({ subtotal, discount, shipping }),
  };
};

// ---------------------------------------------------------------------------
// Payment quote: a signed note of what the customer was asked to pay
// ---------------------------------------------------------------------------

const cartFingerprint = ({ items, couponCode, shippingAddressId }) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([
      normalizeItems(items).map((item) => [String(item.productId), item.quantity]),
      String(couponCode || '').trim().toUpperCase(),
      String(shippingAddressId || ''),
    ]))
    .digest('hex');

export const signQuote = ({ userId, razorpayOrderId, request, order }) =>
  jwt.sign(
    {
      purpose: 'checkout-quote',
      uid: userId,
      rzp: razorpayOrderId,
      cart: cartFingerprint(request),
      items: order.items.map((item) => ({ id: item.productId, price: item.actualPrice })),
      discount: order.discount,
      shipping: order.shipping,
      total: order.total,
      at: Date.now(),
    },
    config.jwt.secret,
    { expiresIn: '1d' }
  );

/** Returns the quote, or null when it is missing, expired or for a different order */
export const readQuote = (token, { userId, razorpayOrderId, request }) => {
  if (!token) return null;
  try {
    const quote = jwt.verify(token, config.jwt.secret);
    const matches =
      quote.purpose === 'checkout-quote' &&
      quote.uid === userId &&
      quote.rzp === razorpayOrderId &&
      quote.cart === cartFingerprint(request);
    return matches ? quote : null;
  } catch {
    return null;
  }
};

/**
 * Add the GST amount to an order row. GST is not stored in its own column,
 * it is the part of the total that is not items or shipping.
 */
export const withTaxAmount = (order) => {
  if (!order) return order;
  const tax =
    Number(order.total_amount) -
    (Number(order.subtotal) - Number(order.discount_amount || 0)) -
    Number(order.shipping_charge || 0);
  return { ...order, tax_amount: Math.max(0, round2(tax)) };
};
