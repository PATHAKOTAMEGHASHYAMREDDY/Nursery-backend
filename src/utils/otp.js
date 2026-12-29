import crypto from 'crypto';
import { pool } from '../config/database.js';
import { config } from '../config/env.js';

const TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_ATTEMPTS = 5;
const RESEND_WAIT_MS = 30 * 1000; // 30 seconds

// Used only when the auth_temp_data table is not there yet (migration 018)
const memoryStore = new Map();

const isMissingTable = (error) => error.code === '42P01';

/** Run the database version, or the in-memory version if the table is missing */
const withFallback = async (databaseAction, memoryAction) => {
  try {
    return await databaseAction();
  } catch (error) {
    if (!isMissingTable(error)) throw error;
    return memoryAction();
  }
};

const readMemory = (key) => {
  const record = memoryStore.get(key);
  if (record && record.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return record || null;
};

// ---------------------------------------------------------------------------
// Short-lived data (OTPs, verified emails, unfinished registrations)
// ---------------------------------------------------------------------------

export const saveTempData = (key, data, ttlMs = TTL_MS) =>
  withFallback(
    () =>
      pool.query(
        `INSERT INTO auth_temp_data (key, data, attempts, created_at, expires_at)
         VALUES ($1, $2, 0, NOW(), NOW() + ($3 * INTERVAL '1 millisecond'))
         ON CONFLICT (key) DO UPDATE
         SET data = EXCLUDED.data, attempts = 0, created_at = NOW(), expires_at = EXCLUDED.expires_at`,
        [key, JSON.stringify(data), ttlMs]
      ),
    () => memoryStore.set(key, { data, attempts: 0, createdAt: Date.now(), expiresAt: Date.now() + ttlMs })
  );

export const readTempData = (key) =>
  withFallback(
    async () => {
      const result = await pool.query(
        'SELECT data FROM auth_temp_data WHERE key = $1 AND expires_at > NOW()',
        [key]
      );
      return result.rows[0]?.data ?? null;
    },
    () => readMemory(key)?.data ?? null
  );

export const deleteTempData = (key) =>
  withFallback(
    () => pool.query('DELETE FROM auth_temp_data WHERE key = $1', [key]),
    () => memoryStore.delete(key)
  );

// ---------------------------------------------------------------------------
// OTP
// ---------------------------------------------------------------------------

const otpKey = (email, purpose) => `otp:${email.trim().toLowerCase()}:${purpose}`;

// The code itself is never stored, only a keyed hash of it
const hashOTP = (key, otp) =>
  crypto.createHmac('sha256', config.jwt.secret).update(`${key}:${String(otp).trim()}`).digest('hex');

/** Generate a 6-digit OTP */
export const generateOTP = () => crypto.randomInt(100000, 1000000).toString();

/** Save an OTP for 10 minutes */
export const storeOTP = async (email, otp, purpose = 'login') => {
  const key = otpKey(email, purpose);
  await saveTempData(key, { hash: hashOTP(key, otp) });
};

/**
 * Check an OTP. Each check counts as one attempt.
 * With `consume: false` a correct OTP stays valid for the next step.
 */
export const verifyOTP = async (email, otp, purpose = 'login', { consume = true } = {}) => {
  const key = otpKey(email, purpose);

  // Count the attempt first, so many requests at once cannot pass the limit
  const record = await withFallback(
    async () => {
      const result = await pool.query(
        `UPDATE auth_temp_data SET attempts = attempts + 1
         WHERE key = $1 AND expires_at > NOW()
         RETURNING data, attempts`,
        [key]
      );
      return result.rows[0] || null;
    },
    () => {
      const saved = readMemory(key);
      if (saved) saved.attempts++;
      return saved;
    }
  );

  if (!record) {
    return { valid: false, error: 'OTP not found or expired' };
  }
  if (record.attempts > MAX_ATTEMPTS) {
    return { valid: false, error: 'Too many invalid attempts. Please request a new OTP.', attemptsLeft: 0 };
  }
  if (record.data.hash !== hashOTP(key, otp)) {
    return { valid: false, error: 'Invalid OTP', attemptsLeft: MAX_ATTEMPTS - record.attempts };
  }

  if (consume) {
    await deleteTempData(key);
  } else {
    // A correct OTP does not use up an attempt
    await withFallback(
      () => pool.query('UPDATE auth_temp_data SET attempts = GREATEST(attempts - 1, 0) WHERE key = $1', [key]),
      () => { record.attempts = Math.max(record.attempts - 1, 0); }
    );
  }
  return { valid: true };
};

/** An OTP can be sent again after 30 seconds */
export const canResendOTP = async (email, purpose = 'login') => {
  const key = otpKey(email, purpose);
  const ageMs = await withFallback(
    async () => {
      const result = await pool.query(
        `SELECT EXTRACT(EPOCH FROM (NOW() - created_at)) * 1000 AS age
         FROM auth_temp_data WHERE key = $1 AND expires_at > NOW()`,
        [key]
      );
      return result.rows[0] ? Number(result.rows[0].age) : null;
    },
    () => {
      const saved = readMemory(key);
      return saved ? Date.now() - saved.createdAt : null;
    }
  );

  if (ageMs !== null && ageMs < RESEND_WAIT_MS) {
    const waitTime = Math.ceil((RESEND_WAIT_MS - ageMs) / 1000);
    return { canResend: false, error: `Please wait ${waitTime} seconds before requesting a new OTP` };
  }
  return { canResend: true };
};

// Remove expired data every 30 minutes
setInterval(() => {
  for (const key of memoryStore.keys()) readMemory(key);
  pool.query('DELETE FROM auth_temp_data WHERE expires_at < NOW()').catch(() => {});
}, 30 * 60 * 1000).unref();
