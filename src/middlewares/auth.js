import { verifyToken, extractToken } from '../config/auth.js';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { asyncHandler } from './errorHandler.js';
import { config } from '../config/env.js';
import { isLoginCurrent } from '../utils/loginToken.js';
import { findAccountById } from '../utils/accounts.js';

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
    const account = await findAccountById(decoded.userId);

    if (!account) {
      throw new UnauthorizedError('User not found');
    }

    const { password_hash, ...user } = account;
    if (!isLoginCurrent(decoded, password_hash)) {
      throw new UnauthorizedError('Your password was changed. Please log in again.');
    }

    // Attach user to request (never with the password hash)
    req.user = user;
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

      const account = await findAccountById(decoded.userId);

      if (account) {
        const { password_hash, ...user } = account;
        if (isLoginCurrent(decoded, password_hash)) req.user = user;
      }
    } catch (error) {
      // Silently fail for optional auth
      console.log('Optional auth failed:', error.message);
    }
  }

  next();
});
