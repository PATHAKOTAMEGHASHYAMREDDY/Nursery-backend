import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { query } from '../config/database.js';
import { sendOTPEmail, sendWelcomeEmail } from '../config/email.js';
import { config } from '../config/env.js';
import { generateOTP, storeOTP, verifyOTP, canResendOTP } from '../utils/otp.js';
import { notifyNewCustomer } from '../utils/notifications.js';

const router = express.Router();

/**
 * Traditional Login (email + password)
 * POST /api/v1/auth/login
 */
router.post('/login', async (req, res) => {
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
    const userQuery = 'SELECT id, email, full_name, phone, role, password_hash FROM profiles WHERE email = $1';
    const userResult = await query(userQuery, [email.toLowerCase()]);

    if (userResult.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    const user = userResult.rows[0];

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      config.jwt.secret,
      { expiresIn: '7d' }
    );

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
router.post('/request-login-otp', async (req, res) => {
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
    const userQuery = 'SELECT id, email, full_name, role FROM profiles WHERE email = $1';
    const userResult = await query(userQuery, [email.toLowerCase()]);

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No account found with this email'
      });
    }

    // Check rate limiting
    const resendCheck = canResendOTP(email, 'login');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    storeOTP(email, otp, 'login');

    // Send OTP email
    await sendOTPEmail(email, otp, 'login');

    res.json({
      success: true,
      message: 'OTP sent to your email',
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
router.post('/verify-login-otp', async (req, res) => {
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
    const otpVerification = verifyOTP(email, otp, 'login');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Get user details
    const userQuery = 'SELECT id, email, full_name, phone, role FROM profiles WHERE email = $1';
    const userResult = await query(userQuery, [email.toLowerCase()]);

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const user = userResult.rows[0];

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      config.jwt.secret,
      { expiresIn: '7d' }
    );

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
router.post('/request-register-otp', async (req, res) => {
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
    const existingUser = await query('SELECT id FROM profiles WHERE email = $1', [email.toLowerCase()]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered. Please login instead.'
      });
    }

    // Check rate limiting for OTP
    const resendCheck = canResendOTP(email, 'register');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    storeOTP(email, otp, 'register');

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
router.post('/verify-register-otp', async (req, res) => {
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
    const otpVerification = verifyOTP(email, otp, 'register');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Store verified email temporarily
    global.verifiedEmails = global.verifiedEmails || new Map();
    global.verifiedEmails.set(email.toLowerCase(), {
      verifiedAt: Date.now(),
      expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes to complete registration
    });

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
    global.verifiedEmails = global.verifiedEmails || new Map();
    const verification = global.verifiedEmails.get(email.toLowerCase());

    if (!verification || verification.expiresAt < Date.now()) {
      return res.status(400).json({
        success: false,
        message: 'Email verification expired. Please verify your email again.'
      });
    }

    // Check if user already exists (double check)
    const existingUser = await query('SELECT id FROM profiles WHERE email = $1', [email.toLowerCase()]);
    if (existingUser.rows.length > 0) {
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
    global.verifiedEmails.delete(email.toLowerCase());

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      config.jwt.secret,
      { expiresIn: '7d' }
    );

    // Send welcome email (don't wait for it)
    sendWelcomeEmail(user.email, user.full_name).catch(err => 
      console.error('Welcome email error:', err)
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
router.post('/register', async (req, res) => {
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
    const existingUser = await query('SELECT id FROM profiles WHERE email = $1', [email.toLowerCase()]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Email already registered'
      });
    }

    // Check rate limiting for OTP
    const resendCheck = canResendOTP(email, 'register');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Hash password
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // Store user data temporarily (in production, use a temporary table or Redis)
    // For now, we'll store the hashed password in OTP store with user data
    const otp = generateOTP();
    storeOTP(email, otp, 'register');

    // Store registration data temporarily
    global.pendingRegistrations = global.pendingRegistrations || new Map();
    global.pendingRegistrations.set(email.toLowerCase(), {
      email: email.toLowerCase(),
      full_name,
      phone: phone || null,
      password_hash: passwordHash,
      expiresAt: Date.now() + 10 * 60 * 1000 // 10 minutes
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
router.post('/verify-registration-otp', async (req, res) => {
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
    const otpVerification = verifyOTP(email, otp, 'register');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Get pending registration data
    global.pendingRegistrations = global.pendingRegistrations || new Map();
    const registrationData = global.pendingRegistrations.get(email.toLowerCase());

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
    global.pendingRegistrations.delete(email.toLowerCase());

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      config.jwt.secret,
      { expiresIn: '7d' }
    );

    // Send welcome email (don't wait for it)
    sendWelcomeEmail(user.email, user.full_name).catch(err => 
      console.error('Welcome email error:', err)
    );

    // ⭐ Notify vendors about new customer registration
    console.log(`🔔 Attempting to create notification for new customer: ${user.full_name}`);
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
router.post('/forgot-password', async (req, res) => {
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
    const userQuery = 'SELECT id, email, full_name FROM profiles WHERE email = $1';
    const userResult = await query(userQuery, [email.toLowerCase()]);

    // Always return success even if user doesn't exist (security best practice)
    if (userResult.rows.length === 0) {
      return res.json({
        success: true,
        message: 'If an account exists with this email, an OTP has been sent'
      });
    }

    // Check rate limiting
    const resendCheck = canResendOTP(email, 'reset');
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store OTP
    const otp = generateOTP();
    storeOTP(email, otp, 'reset');

    // Send OTP email
    await sendOTPEmail(email, otp, 'reset');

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
 * Verify reset OTP and set new password
 * POST /api/v1/auth/reset-password
 */
router.post('/reset-password', async (req, res) => {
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
    const otpVerification = verifyOTP(email, otp, 'reset');
    if (!otpVerification.valid) {
      return res.status(400).json({
        success: false,
        message: otpVerification.error,
        attemptsLeft: otpVerification.attemptsLeft
      });
    }

    // Check if user exists
    const userQuery = 'SELECT id FROM profiles WHERE email = $1';
    const userResult = await query(userQuery, [email.toLowerCase()]);

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Hash password on server-side
    const passwordHash = await bcrypt.hash(new_password, 10);

    // Update password
    const updateQuery = `
      UPDATE profiles 
      SET password_hash = $1, updated_at = NOW() 
      WHERE email = $2
    `;
    await query(updateQuery, [passwordHash, email.toLowerCase()]);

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
router.post('/resend-otp', async (req, res) => {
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

    // Check rate limiting
    const resendCheck = canResendOTP(email, purpose);
    if (!resendCheck.canResend) {
      return res.status(429).json({
        success: false,
        message: resendCheck.error
      });
    }

    // Generate and store new OTP
    const otp = generateOTP();
    storeOTP(email, otp, purpose);

    // Send OTP email
    await sendOTPEmail(email, otp, purpose);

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
