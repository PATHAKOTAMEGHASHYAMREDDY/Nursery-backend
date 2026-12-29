/**
 * Data formatting utilities
 */

/**
 * Format date to IST
 */
export const formatDateIST = (date) => {
  if (!date) return null;
  return new Date(date).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

/**
 * Format currency to INR
 */
export const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(amount);
};

/**
 * Format phone number
 */
export const formatPhoneNumber = (phone) => {
  if (!phone) return '';
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return phone;
};

/**
 * Format weight
 */
export const formatWeight = (weightKg) => {
  if (!weightKg) return '';
  if (weightKg < 1) {
    return `${(weightKg * 1000).toFixed(0)}g`;
  }
  return `${weightKg.toFixed(2)}kg`;
};

/**
 * Truncate text
 */
export const truncate = (text, maxLength = 100) => {
  if (!text || text.length <= maxLength) return text;
  return text.substring(0, maxLength).trim() + '...';
};

/**
 * Format order status
 */
export const formatOrderStatus = (status) => {
  const statusMap = {
    pending_payment: 'Pending Payment',
    paid: 'Paid',
    processing: 'Processing',
    packed: 'Packed',
    shipped: 'Shipped',
    delivered: 'Delivered',
    cancelled: 'Cancelled',
  };
  return statusMap[status] || status;
};

/**
 * Format payment status
 */
export const formatPaymentStatus = (status) => {
  const statusMap = {
    pending: 'Pending',
    success: 'Success',
    failed: 'Failed',
    refunded: 'Refunded',
  };
  return statusMap[status] || status;
};
