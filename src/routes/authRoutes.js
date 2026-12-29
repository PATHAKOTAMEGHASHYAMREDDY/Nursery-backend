import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/database.js';
import { sendOTPEmail, sendWelcomeEmail } from '../config/email.js';
import {
  generateOTP,
  storeOTP,
  verifyOTP,
  canResendOTP,
  saveTempData,
  readTempData,
  deleteTempData,
} from '../utils/otp.js';
import { authLimiter, otpLimiter } from '../middlewares/rateLimit.js';
import { createLoginToken } from '../utils/loginToken.js';
import { findAccountByEmail, savePassword } from '../utils/accounts.js';
import { notifyNewCustomer } from '../utils/notifications.js';

const router = express.Router();

const verifiedKey = (email) => `verified:${email.trim().toLowerCase()}`;
const pendingKey = (email) => `pending:${email.trim().toLowerCase()}`;

// Every route here works with text values
router.use((req, res, next) => {
  const values = Object.values(req.body || {});
  if (values.some((value) => value !== null && typeof value === 'object')) {
    return res.status(400).json({ success: false, message: 'Invalid input' });
  }
  if (typeof req.body?.email === 'string') req.body.email = req.body.email.trim();
  next();
});

/**
 * Traditional Login (email + password)
 * POST /api/v1/auth/login
 */
router.post('/login', authLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required'
      });
    }

    // Get user details
    const user = await findAccountByEmail(email.toLowerCase());

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Generate JWT token
    const token = createLoginToken(user, user.password_hash);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Login failed'
    });
  }
});

/**
 * Request OTP for login
 * POST /api/v1/auth/request-login-otp
 */
router.post('/request-login-otp', otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;

    // Validate input
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    // Check if user exists
    const user = await findAccountByEmail(email.toLowerCase());

    // Unknown emails go through the same steps but get no email, so the reply
    // does not show which emails have an account
    const hasAccount = user !== null;

    // Check rate limiting
    const resendCheck = await canResendOTP(email, 'login');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    await storeOTP(email, otp, 'login');

    // Send OTP email
    if (hasAccount) await sendOTPEmail(email, otp, 'login');

    res.json({
      success: true,
      message: 'If an account exists with this email, an OTP has been sent',
      email: email
    });
  } catch (error) {
    console.error('Request login OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send OTP'
    });
  }
});

/**
 * Verify OTP and login
 * POST /api/v1/auth/verify-login-otp
 */
router.post('/verify-login-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;

    // Validate input
    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required'
      });
    }

    // Verify OTP
    const otpVerification = await verifyOTP(email, otp, 'login');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Get user details
    const user = await findAccountByEmail(email.toLowerCase());

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Generate JWT token
    const token = createLoginToken(user, user.password_hash);

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Verify login OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify OTP'
    });
  }
});

/**
 * Request OTP for registration (Step 1 - Email only)
 * POST /api/v1/auth/request-register-otp
 */
router.post('/request-register-otp', otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;

    // Validate input
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    // Check if user already exists
    const existingUser = await findAccountByEmail(email.toLowerCase());
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered. Please login instead.'
      });
    }

    // Check rate limiting for OTP
    const resendCheck = await canResendOTP(email, 'register');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    await storeOTP(email, otp, 'register');

    // Send OTP email
    await sendOTPEmail(email, otp, 'register');

    res.json({
      success: true,
      message: 'Verification OTP sent to your email',
      email: email
    });
  } catch (error) {
    console.error('Request register OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to send OTP'
    });
  }
});

/**
 * Verify registration OTP (Step 2 - Verify email)
 * POST /api/v1/auth/verify-register-otp
 */
router.post('/verify-register-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;

    // Validate input
    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required'
      });
    }

    // Verify OTP
    const otpVerification = await verifyOTP(email, otp, 'register');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Store verified email temporarily
    await saveTempData(verifiedKey(email), { verified: true }); // 10 minutes to complete registration

    res.json({
      success: true,
      message: 'Email verified successfully',
      email: email
    });
  } catch (error) {
    console.error('Verify register OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'OTP verification failed'
    });
  }
});

/**
 * Complete registration with user details (Step 3 - Create account)
 * POST /api/v1/auth/complete-registration
 */
router.post('/complete-registration', async (req, res) => {
  try {
    const { email, full_name, phone, password } = req.body;

    // Validate input
    if (!email || !full_name || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Check if email was verified
    const verification = await readTempData(verifiedKey(email));

    if (!verification) {
      return res.status(400).json({
        success: false,
        message: 'Email verification expired. Please verify your email again.'
      });
    }

    // Check if user already exists (double check)
    const existingUser = await findAccountByEmail(email.toLowerCase());
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered'
      });
    }

    // Hash password on server-side
    const passwordHash = await bcrypt.hash(password, 10);

    // Create user account
    const insertQuery = `
      INSERT INTO profiles (email, full_name, phone, password_hash, role)
      VALUES ($1, $2, $3, $4, 'customer')
      RETURNING id, email, full_name, phone, role, created_at
    `;

    const result = await query(insertQuery, [
      email.toLowerCase(),
      full_name,
      phone,
      passwordHash
    ]);

    const user = result.rows[0];

    // Clean up verified email record
    await deleteTempData(verifiedKey(email));

    // Generate JWT token
    const token = createLoginToken(user, passwordHash);

    // Send welcome email (don't wait for it)
    sendWelcomeEmail(user.email, user.full_name).catch(err => 
      console.error('Welcome email error:', err)
    );

    // Tell vendors about the new customer (never fails the registration)
    notifyNewCustomer(user.full_name).catch(err =>
      console.error('New customer notification error:', err)
    );

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Complete registration error:', error);
    res.status(500).json({
      success: false,
      message: 'Registration failed'
    });
  }
});

/**
 * Register new user (send OTP for email verification)
 * POST /api/v1/auth/register
 */
router.post('/register', otpLimiter, async (req, res) => {
  try {
    const { email, full_name, phone, password } = req.body;

    // Validate input
    if (!email || !full_name || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email, name, and password are required'
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Check if user already exists
    const existingUser = await findAccountByEmail(email.toLowerCase());
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered'
      });
    }

    // Check rate limiting for OTP
    const resendCheck = await canResendOTP(email, 'register');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Hash password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    const otp = generateOTP();
    await storeOTP(email, otp, 'register');

    // Store registration data temporarily
    await saveTempData(pendingKey(email), {
      email: email.toLowerCase(),
      full_name,
      phone: phone || null,
      password_hash: passwordHash
    });

    // Send OTP email
    await sendOTPEmail(email, otp, 'register');

    res.json({
      success: true,
      message: 'Verification OTP sent to your email',
      email: email
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({
      success: false,
      message: 'Registration failed'
    });
  }
});

/**
 * Verify registration OTP and create account
 * POST /api/v1/auth/verify-registration-otp
 */
router.post('/verify-registration-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;

    // Validate input
    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required'
      });
    }

    // Verify OTP
    const otpVerification = await verifyOTP(email, otp, 'register');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Get pending registration data
    const registrationData = await readTempData(pendingKey(email));

    if (!registrationData) {
      return res.status(400).json({
        success: false,
        message: 'Registration data expired. Please register again.'
      });
    }

    // Create user account
    const insertQuery = `
      INSERT INTO profiles (email, full_name, phone, password_hash, role)
      VALUES ($1, $2, $3, $4, 'customer')
      RETURNING id, email, full_name, phone, role, created_at
    `;

    const result = await query(insertQuery, [
      registrationData.email,
      registrationData.full_name,
      registrationData.phone,
      registrationData.password_hash
    ]);

    const user = result.rows[0];

    // Clean up pending registration
    await deleteTempData(pendingKey(email));

    // Generate JWT token
    const token = createLoginToken(user, registrationData.password_hash);

    // Send welcome email (don't wait for it)
    sendWelcomeEmail(user.email, user.full_name).catch(err => 
      console.error('Welcome email error:', err)
    );

    // ⭐ Notify vendors about new customer registration
    try {
      await notifyNewCustomer(user.full_name);
    } catch (notifError) {
      // Don't fail registration if notification fails
      console.error('Failed to create new customer notification:', notifError);
    }

    res.status(201).json({
      success: true,
      message: 'Registration successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        phone: user.phone,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Verify registration OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to complete registration'
    });
  }
});

/**
 * Request password reset OTP
 * POST /api/v1/auth/forgot-password
 */
router.post('/forgot-password', otpLimiter, async (req, res) => {
  try {
    const { email } = req.body;

    // Validate input
    if (!email) {
      return res.status(400).json({
        success: false,
        message: 'Email is required'
      });
    }

    // Check if user exists
    const user = await findAccountByEmail(email.toLowerCase());

    // Unknown emails go through the same steps but get no email, so the reply
    // does not show which emails have an account
    const hasAccount = user !== null;

    // Check rate limiting
    const resendCheck = await canResendOTP(email, 'reset');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    await storeOTP(email, otp, 'reset');

    // Send OTP email
    if (hasAccount) await sendOTPEmail(email, otp, 'reset');

    res.json({
      success: true,
      message: 'If an account exists with this email, an OTP has been sent',
      email: email
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process request'
    });
  }
});

/**
 * Check a password reset OTP without using it up
 * POST /api/v1/auth/verify-reset-otp
 */
router.post('/verify-reset-otp', authLimiter, async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Email and OTP are required'
      });
    }

    const otpVerification = await verifyOTP(email, otp, 'reset', { consume: false });
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    res.json({ success: true, message: 'OTP verified successfully' });
  } catch (error) {
    console.error('Verify reset OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to verify OTP'
    });
  }
});

/**
 * Verify reset OTP and set new password
 * POST /api/v1/auth/reset-password
 */
router.post('/reset-password', authLimiter, async (req, res) => {
  try {
    const { email, otp, new_password } = req.body;

    // Validate input
    if (!email || !otp || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'Email, OTP, and new password are required'
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters'
      });
    }

    // Verify OTP
    const otpVerification = await verifyOTP(email, otp, 'reset');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Check if user exists
    const user = await findAccountByEmail(email.toLowerCase());

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Hash password on server-side
    const passwordHash = await bcrypt.hash(new_password, 10);

    // Update password
    await savePassword(user, passwordHash);

    res.json({
      success: true,
      message: 'Password reset successful. You can now login with your new password.'
    });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to reset password'
    });
  }
});

/**
 * Resend OTP
 * POST /api/v1/auth/resend-otp
 */
router.post('/resend-otp', otpLimiter, async (req, res) => {
  try {
    const { email, purpose } = req.body;

    if (!email || !purpose) {
      return res.status(400).json({
        success: false,
        message: 'Email and purpose are required'
      });
    }

    if (!['login', 'register', 'reset'].includes(purpose)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid purpose'
      });
    }

    // Login and reset codes are only for existing accounts. The reply is the same
    // either way, so it does not show which emails are registered.
    let sendEmail = true;
    if (purpose !== 'register') {
      sendEmail = (await findAccountByEmail(email.toLowerCase())) !== null;
    }

    // Check rate limiting
    const resendCheck = await canResendOTP(email, purpose);
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store new OTP
    const otp = generateOTP();
    await storeOTP(email, otp, purpose);

    // Send OTP email
    if (sendEmail) await sendOTPEmail(email, otp, purpose);

    res.json({
      success: true,
      message: 'New OTP sent to your email'
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to resend OTP'
    });
  }
});

export default router;
