import crypto from 'crypto';

// In-memory OTP storage (for production, use Redis or database)
const otpStore = new Map();

/**
 * Generate a 6-digit OTP
 */
export const generateOTP = () => {
  return crypto.randomInt(100000, 999999).toString();
};

/**
 * Store OTP with expiration (10 minutes)
 * Email is normalized to lowercase for case-insensitive lookups
 */
export const storeOTP = (email, otp, purpose = 'login') => {
  const key = `${email.toLowerCase()}:${purpose}`;
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

  otpStore.set(key, {
    otp,
    expiresAt,
    attempts: 0,
    maxAttempts: 5
  });

  // Clean up expired OTPs
  cleanupExpiredOTPs();

  return { expiresAt };
};

/**
 * Verify OTP
 * Email is normalized to lowercase for case-insensitive lookups
 */
export const verifyOTP = (email, otp, purpose = 'login') => {
  const key = `${email.toLowerCase()}:${purpose}`;
  const record = otpStore.get(key);

  if (!record) {
    return { valid: false, error: 'OTP not found or expired' };
  }

  // Check expiration
  if (Date.now() > record.expiresAt) {
    otpStore.delete(key);
    return { valid: false, error: 'OTP has expired' };
  }

  // Check max attempts
  if (record.attempts >= record.maxAttempts) {
    otpStore.delete(key);
    return { valid: false, error: 'Too many invalid attempts' };
  }

  // Verify OTP
  if (record.otp !== otp) {
    record.attempts++;
    otpStore.set(key, record);
    return { 
      valid: false, 
      error: 'Invalid OTP',
      attemptsLeft: record.maxAttempts - record.attempts
    };
  }

  // OTP is valid - delete it
  otpStore.delete(key);
  return { valid: true };
};

/**
 * Check if OTP can be resent (rate limiting)
 * Email is normalized to lowercase for case-insensitive lookups
 */
export const canResendOTP = (email, purpose = 'login') => {
  const key = `${email.toLowerCase()}:${purpose}`;
  const record = otpStore.get(key);

  if (!record) {
    return { canResend: true };
  }

  // Allow resend after 30 seconds (reduced from 1 minute for better UX)
  const timeElapsed = Date.now() - (record.expiresAt - 10 * 60 * 1000);
  const minResendInterval = 30 * 1000; // 30 seconds

  if (timeElapsed < minResendInterval) {
    const waitTime = Math.ceil((minResendInterval - timeElapsed) / 1000);
    return { 
      canResend: false, 
      error: `Please wait ${waitTime} seconds before requesting a new OTP` 
    };
  }

  return { canResend: true };
};

/**
 * Clean up expired OTPs (called periodically)
 */
const cleanupExpiredOTPs = () => {
  const now = Date.now();
  for (const [key, record] of otpStore.entries()) {
    if (now > record.expiresAt) {
      otpStore.delete(key);
    }
  }
};

/**
 * Delete OTP manually
 * Email is normalized to lowercase for case-insensitive lookups
 */
export const deleteOTP = (email, purpose = 'login') => {
  const key = `${email.toLowerCase()}:${purpose}`;
  otpStore.delete(key);
};

// Run cleanup every 5 minutes
setInterval(cleanupExpiredOTPs, 5 * 60 * 1000);
