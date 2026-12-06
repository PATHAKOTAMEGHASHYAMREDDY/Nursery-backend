import { ForbiddenError } from '../utils/errors.js';

/**
 * Require specific role middleware
 * Must be used after authenticate middleware
 */
export const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      throw new ForbiddenError('Authentication required');
    }

    if (!roles.includes(req.user.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }

    next();
  };
};

/**
 * Require vendor role
 */
export const requireVendor = requireRole('vendor');

/**
 * Require customer role
 */
export const requireCustomer = requireRole('customer');

/**
 * Require any authenticated user
 */
export const requireAuth = (req, res, next) => {
  if (!req.user) {
    throw new ForbiddenError('Authentication required');
  }
  next();
};
