import { verifyToken, extractToken } from '../config/auth.js';
import { pool } from '../config/database.js';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { asyncHandler } from './errorHandler.js';
import { config } from '../config/env.js';

/**
 * Authentication middleware
 * Verifies JWT token and attaches user to request
 */
export const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req.headers.authorization);

  if (!token) {
    throw new UnauthorizedError('Access token is required');
  }

  try {
    // Verify token using unified JWT secret from config
    const jwt = await import('jsonwebtoken');
    const decoded = jwt.default.verify(token, config.jwt.secret);

    // Get user from database
    const result = await pool.query(
      'SELECT id, email, full_name, phone, role FROM profiles WHERE id = $1',
      [decoded.userId]
    );

    if (result.rows.length === 0) {
      throw new UnauthorizedError('User not found');
    }

    // Attach user to request
    req.user = result.rows[0];
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      throw new UnauthorizedError('Invalid or expired token');
    }
    throw error;
  }
});

/**
 * Optional authentication middleware
 * Attaches user if token is present, but doesn't require it
 */
export const optionalAuthenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req.headers.authorization);

  if (token) {
    try {
      const jwt = await import('jsonwebtoken');
      const decoded = jwt.default.verify(token, config.jwt.secret);

      const result = await pool.query(
        'SELECT id, email, full_name, phone, role FROM profiles WHERE id = $1',
        [decoded.userId]
      );

      if (result.rows.length > 0) {
        req.user = result.rows[0];
      }
    } catch (error) {
      // Silently fail for optional auth
      console.log('Optional auth failed:', error.message);
    }
  }

  next();
});
