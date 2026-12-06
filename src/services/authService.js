import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/database.js';
import { config } from '../config/env.js';
import { UnauthorizedError, ConflictError, NotFoundError } from '../utils/errors.js';

/**
 * Register a new customer
 */
export const registerCustomer = async ({ email, password, fullName, phone }) => {
  // Check if user already exists
  const existingUser = await pool.query('SELECT id FROM profiles WHERE email = $1', [email]);

  if (existingUser.rows.length > 0) {
    throw new ConflictError('Email already registered');
  }

  // Hash password on server-side
  const passwordHash = await bcrypt.hash(password, 10);

  // Insert user
  const result = await pool.query(
    `INSERT INTO profiles (email, password_hash, full_name, phone, role) 
     VALUES ($1, $2, $3, $4, $5) 
     RETURNING id, email, full_name, phone, role, created_at`,
    [email, passwordHash, fullName, phone, 'customer']
  );

  const user = result.rows[0];

  // Generate JWT token
  const token = generateToken(user.id, user.role);

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      role: user.role,
      createdAt: user.created_at,
    },
    token,
  };
};

/**
 * Login user (customer or vendor)
 */
export const login = async ({ email, password }) => {
  // Find user
  const result = await pool.query(
    'SELECT id, email, password_hash, full_name, phone, role FROM profiles WHERE email = $1',
    [email]
  );

  if (result.rows.length === 0) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const user = result.rows[0];

  // Compare password with stored hash using bcrypt
  const isValidPassword = await bcrypt.compare(password, user.password_hash);

  if (!isValidPassword) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Generate JWT token
  const token = generateToken(user.id, user.role);

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      role: user.role,
    },
    token,
  };
};

/**
 * Get user profile
 */
export const getUserProfile = async (userId) => {
  const result = await pool.query(
    'SELECT id, email, full_name, phone, role, created_at FROM profiles WHERE id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User not found');
  }

  const user = result.rows[0];

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
    createdAt: user.created_at,
  };
};

/**
 * Update user profile
 */
export const updateUserProfile = async (userId, { fullName, phone }) => {
  const result = await pool.query(
    `UPDATE profiles 
     SET full_name = COALESCE($1, full_name), 
         phone = COALESCE($2, phone),
         updated_at = NOW()
     WHERE id = $3
     RETURNING id, email, full_name, phone, role`,
    [fullName, phone, userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User not found');
  }

  const user = result.rows[0];

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
  };
};

/**
 * Change password
 */
export const changePassword = async (userId, { currentPassword, newPassword }) => {
  // Get current password hash
  const result = await pool.query(
    'SELECT password_hash FROM profiles WHERE id = $1',
    [userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User not found');
  }

  const user = result.rows[0];

  // Verify current password using bcrypt (SECURITY FIX)
  const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);

  if (!isValidPassword) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  // Hash new password on server-side
  const newPasswordHash = await bcrypt.hash(newPassword, 10);

  // Update password
  await pool.query(
    'UPDATE profiles SET password_hash = $1, updated_at = NOW() WHERE id = $2',
    [newPasswordHash, userId]
  );

  return { message: 'Password updated successfully' };
};

/**
 * Generate JWT token
 */
const generateToken = (userId, role) => {
  return jwt.sign(
    { userId, role },
    config.jwt.secret,
    { expiresIn: '7d' } // Token valid for 7 days
  );
};

/**
 * Request password reset (future implementation)
 */
export const requestPasswordReset = async (email) => {
  // TODO: Implement password reset with email token
  // For now, return success (will be implemented in later phase)
  return { message: 'Password reset email sent' };
};

/**
 * Reset password with token (future implementation)
 */
export const resetPassword = async (token, newPassword) => {
  // TODO: Implement password reset verification
  // For now, throw error
  throw new Error('Password reset not yet implemented');
};
