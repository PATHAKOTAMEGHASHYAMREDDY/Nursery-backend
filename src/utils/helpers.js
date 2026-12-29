/**
 * Helper utility functions
 */

/**
 * Generate unique order number
 * Format: ORD-YYYYMMDD-XXXXXX (random 6 digits)
 */
export const generateOrderNumber = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const random = Math.floor(100000 + Math.random() * 900000);
  
  return `ORD-${year}${month}${day}-${random}`;
};

/**
 * Generate slug from string
 */
export const generateSlug = (text) => {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
};

/**
 * Calculate discount amount
 */
export const calculateDiscount = (subtotal, discount) => {
  if (discount.discount_type === 'percentage') {
    const amount = (subtotal * discount.discount_value) / 100;
    return discount.max_discount ? Math.min(amount, discount.max_discount) : amount;
  }
  return discount.discount_value;
};

/**
 * Format price to 2 decimal places
 */
export const formatPrice = (amount) => {
  return parseFloat(amount).toFixed(2);
};

/**
 * Check if date is in range
 */
export const isDateInRange = (date, startDate, endDate) => {
  const checkDate = new Date(date);
  const start = new Date(startDate);
  const end = new Date(endDate);
  return checkDate >= start && checkDate <= end;
};

/**
 * Sanitize user input
 */
export const sanitizeInput = (input) => {
  if (typeof input !== 'string') return input;
  return input.trim().replace(/[<>]/g, '');
};

/**
 * Generate random alphanumeric code
 */
export const generateCode = (length = 8) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < length; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

/**
 * Sleep/delay function
 */
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Paginate array
 */
export const paginate = (array, page = 1, limit = 12) => {
  const offset = (page - 1) * limit;
  return {
    data: array.slice(offset, offset + limit),
    total: array.length,
    page,
    limit,
    totalPages: Math.ceil(array.length / limit),
  };
};
